"""进程堆内存归还。

glibc 的 malloc 在图片解码、Markdown 渲染这类大块分配释放后不会主动把空闲页
还给内核，长时间运行后 RSS 会停在历史峰值附近。这里在进程空闲时调用
malloc_trim(0) 把可回收的空闲页交回操作系统。

约束：
- 仅在 Linux/glibc 下生效，其它平台直接跳过，不影响启动；
- 只在没有正在处理的动态请求时整理，避免和请求抢 malloc 锁；
- 后台常驻线程只有一个，stop 之后可再次 start。
"""
from __future__ import annotations

import ctypes
import logging
import sys
import threading

logger = logging.getLogger(__name__)

# 整理间隔：10 分钟一次即可，RSS 回落是慢变量，不需要更频繁
TRIM_INTERVAL_SECONDS = 600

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


def _loop(interval_seconds: float) -> None:
    from . import traffic_analytics

    while not _stop_event.wait(interval_seconds):
        try:
            if traffic_analytics.active_request_count() > 0:
                # 有请求在跑时先让过去，下一轮再整理
                continue
        except Exception:
            pass
        trim_heap()


def start_heap_trim_loop(interval_seconds: float = TRIM_INTERVAL_SECONDS) -> bool:
    """启动空闲期堆整理线程；不支持或已在运行时返回 False。"""
    global _worker
    if _load_libc() is None:
        return False
    with _state_lock:
        if _worker is not None and _worker.is_alive():
            return False
        _stop_event.clear()
        _worker = threading.Thread(
            target=_loop,
            args=(max(60.0, float(interval_seconds)),),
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
