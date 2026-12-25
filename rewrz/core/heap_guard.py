"""进程内存维护：过期页面缓存清理与 glibc 空闲页归还。

整页缓存有 20 秒 / 60 秒的短 TTL，但低流量站点上一次性的新页面访问不会
触发同键再次读取，过期条目如果不主动清理就会长期占着内存。这里周期清理
详情页、列表页与订阅源的过期条目；同时 glibc 的 malloc 在大块 HTML 释放后
不会主动把空闲页还给内核，空闲时调用 malloc_trim(0) 把可回收页交回系统。

约束：
- 过期缓存清理跨平台生效；malloc_trim 仅在 Linux/glibc 下执行，其它平台自动跳过；
- 只在没有正在处理的动态请求时整理堆，避免和请求抢 malloc 锁；
- 后台常驻线程只有一个，stop 之后可再次 start。
"""
from __future__ import annotations

import ctypes
import logging
import sys
import threading

logger = logging.getLogger(__name__)

# 维护间隔：短间隔才能让 20 秒 TTL 的过期页面在空闲后尽快释放，
# 也让短时内存验证中 RSS 能及时回落；空闲期单次检查开销很小。
TRIM_INTERVAL_SECONDS = 5

_libc = None
_libc_checked = False
_state_lock = threading.Lock()
_stop_event = threading.Event()
_worker: threading.Thread | None = None


def _load_libc():
    """加载 glibc 并确认存在 malloc_trim；不支持时返回 None。"""
    global _libc, _libc_checked
    with _state_lock:
        if _libc_checked:
            return _libc
        _libc_checked = True
        if not sys.platform.startswith("linux"):
            return None
        try:
            candidate = ctypes.CDLL("libc.so.6")
            if not hasattr(candidate, "malloc_trim"):
                return None
            candidate.malloc_trim.argtypes = [ctypes.c_size_t]
            candidate.malloc_trim.restype = ctypes.c_int
            _libc = candidate
        except (OSError, AttributeError):
            _libc = None
        return _libc


def trim_heap() -> bool:
    """把 glibc 中可回收的空闲页交回内核，返回是否真正执行。"""
    libc = _load_libc()
    if libc is None:
        return False
    try:
        libc.malloc_trim(0)
        return True
    except Exception:
        logger.debug("malloc_trim 执行失败", exc_info=True)
        return False


def prune_expired_caches() -> None:
    """清理各整页缓存与订阅源缓存中已过期的条目。"""
    try:
        from . import public_detail_cache

        public_detail_cache.prune_expired_public_detail_cache()
    except Exception:
        logger.debug("详情页过期缓存清理失败", exc_info=True)
    try:
        from . import public_list_cache

        public_list_cache.prune_expired_public_list_cache()
    except Exception:
        logger.debug("列表页过期缓存清理失败", exc_info=True)
    try:
        from ..api import rss as rss_api

        rss_api.prune_expired_rss_feed_cache()
    except Exception:
        logger.debug("订阅源过期缓存清理失败", exc_info=True)


def _loop(interval_seconds: float) -> None:
    from . import traffic_analytics

    while not _stop_event.wait(interval_seconds):
        prune_expired_caches()
        try:
            if traffic_analytics.active_request_count() > 0:
                # 有请求在跑时先让过去，下一轮再整理
                continue
        except Exception:
            pass
        trim_heap()


def start_heap_trim_loop(interval_seconds: float = TRIM_INTERVAL_SECONDS) -> bool:
    """启动空闲期内存维护线程；已在运行时返回 False。"""
    global _worker
    with _state_lock:
        if _worker is not None and _worker.is_alive():
            return False
        _stop_event.clear()
        _worker = threading.Thread(
            target=_loop,
            args=(max(1.0, float(interval_seconds)),),
            name="rewrz-heap-trim",
            daemon=True,
        )
        _worker.start()
        return True


def stop_heap_trim_loop() -> None:
    """停止空闲期堆整理线程。"""
    global _worker
    with _state_lock:
        thread = _worker
        _worker = None
        _stop_event.set()
    if thread is not None and thread.is_alive():
        thread.join(timeout=2.0)
