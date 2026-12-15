from __future__ import annotations

import threading
import time
import zlib
from datetime import datetime, timezone
from typing import Callable, Iterable, List

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from ..crud import setting as crud_setting
from ..schemas.setting import SettingCreate, SettingUpdate
from .db_write_gate import background_write_gate


HOMEPAGE_STATS_CACHE_KEY = "public_homepage_stats_cache"
FORMAT_ARCHIVE_STATS_CACHE_PREFIX = "public_format_archive_stats_cache"
PUBLIC_METRICS_CACHE_TTL_SECONDS = 900
LOCAL_MEMORY_CACHE_MAX_TTL_SECONDS = 60

_local_cache: dict[str, tuple[float, dict]] = {}
_local_cache_guard = threading.Lock()
_refresh_inflight: set[str] = set()

# 本地缓存与锁都按固定容量收敛：格式归档键含排除格式组合，不能随访问无限登记
_LOCAL_CACHE_MAX_ENTRIES = 64
_LOCAL_CACHE_LOCK_STRIPES = tuple(threading.Lock() for _ in range(64))


def _get_key_lock(cache_key: str) -> threading.Lock:
    index = zlib.crc32(str(cache_key or "").encode("utf-8")) % len(_LOCAL_CACHE_LOCK_STRIPES)
    return _LOCAL_CACHE_LOCK_STRIPES[index]


def _read_local_cache(cache_key: str) -> dict | None:
    now = time.monotonic()
    with _local_cache_guard:
        cached = _local_cache.get(cache_key)
        if cached is None:
            return None
        expires_at, payload = cached
        if expires_at <= now:
            _local_cache.pop(cache_key, None)
            return None
        return dict(payload)


def _write_local_cache(cache_key: str, payload: dict, ttl_seconds: int) -> None:
    memory_ttl = max(1, min(int(ttl_seconds or 0), LOCAL_MEMORY_CACHE_MAX_TTL_SECONDS))
    now = time.monotonic()
    with _local_cache_guard:
        # 写入时顺带清理过期条目，避免长期不访问的键常驻内存
        expired_keys = [key for key, (expires_at, _payload) in _local_cache.items() if expires_at <= now]
        for key in expired_keys:
            _local_cache.pop(key, None)
        while len(_local_cache) >= _LOCAL_CACHE_MAX_ENTRIES and cache_key not in _local_cache:
            oldest_key = min(_local_cache, key=lambda key: _local_cache[key][0])
            _local_cache.pop(oldest_key, None)
        _local_cache[cache_key] = (now + memory_ttl, dict(payload))


def _clear_local_cache(cache_keys: Iterable[str] | None = None) -> None:
    with _local_cache_guard:
        if cache_keys is None:
            _local_cache.clear()
            return
        for cache_key in cache_keys:
            _local_cache.pop(cache_key, None)


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _load_cache_payload(db: Session, cache_key: str) -> dict | None:
    setting = crud_setting.get_setting(db, cache_key)
    if setting is None or not isinstance(setting.value, dict):
        return None
    payload = setting.value.get("value")
    return payload if isinstance(payload, dict) else None


def _save_cache_payload_ungated(db: Session, cache_key: str, payload: dict, description: str) -> None:
    normalized_payload = {"value": payload}
    existing = crud_setting.get_setting(db, cache_key)
    if existing is None:
        try:
            crud_setting.create_setting(
                db,
                SettingCreate(
                    key=cache_key,
                    value=normalized_payload,
                    description=description,
                    category="system",
                    type="json",
                ),
            )
            return
        except IntegrityError:
            # 多 worker 同时冷启动时只有一个进程能插入成功，其余进程改为更新。
            db.rollback()
            existing = crud_setting.get_setting(db, cache_key)
            if existing is None:
                raise

    crud_setting.update_setting(
        db,
        cache_key,
        SettingUpdate(
            value=normalized_payload,
            description=description,
            category="system",
            type="json",
        ),
    )


def _save_cache_payload(
    db: Session,
    cache_key: str,
    payload: dict,
    description: str,
    *,
    gate_timeout: float = 2.0,
) -> bool:
    """在写闸门内落库；拿不到闸门就跳过，避免与后台刷写争抢 SQLite 写锁。"""
    with background_write_gate(timeout=gate_timeout) as acquired:
        if not acquired:
            return False
        _save_cache_payload_ungated(db, cache_key, payload, description)
        return True


def _save_cache_payload_isolated(
    bind,
    cache_key: str,
    payload: dict,
    description: str,
    *,
    gate_timeout: float = 2.0,
) -> bool:
    """用独立短会话写快照。

    请求内的冷启动原先直接在请求会话上 commit，会把整个请求拖进写事务，
    和后台刷写、浏览量落库互相等锁。改成独立会话后写事务只覆盖这一条快照。
    """
    with background_write_gate(timeout=gate_timeout) as acquired:
        if not acquired:
            return False
        session = sessionmaker(bind=bind, autocommit=False, autoflush=False)()
        try:
            _save_cache_payload_ungated(session, cache_key, payload, description)
            return True
        except Exception:
            try:
                session.rollback()
            except Exception:
                pass
            return False
        finally:
            try:
                session.close()
            except Exception:
                pass


def _is_cache_fresh(cached: dict | None, *, ttl_seconds: int, now: datetime | None = None) -> bool:
    if not cached:
        return False
    checked_at_iso = str(cached.get("checked_at_iso", "") or "").strip()
    if not checked_at_iso:
        return False
    try:
        checked_at = datetime.fromisoformat(checked_at_iso)
    except ValueError:
        return False
    current = now or _now_utc()
    if checked_at.tzinfo is None:
        checked_at = checked_at.replace(tzinfo=timezone.utc)
    return (current - checked_at).total_seconds() < max(30, int(ttl_seconds or PUBLIC_METRICS_CACHE_TTL_SECONDS))


def _schedule_snapshot_refresh(
    *,
    cache_key: str,
    loader: Callable[[Session], dict],
    ttl_seconds: int,
    description: str,
    bind,
) -> None:
    """返回过期快照的同时在后台刷新，避免请求同步执行聚合查询。"""
    with _local_cache_guard:
        if cache_key in _refresh_inflight:
            return
        _refresh_inflight.add(cache_key)

    def _worker() -> None:
        session = None
        try:
            session = sessionmaker(bind=bind, autocommit=False, autoflush=False)()
            payload = dict(loader(session) or {})
            now_utc = _now_utc()
            payload["checked_at_iso"] = now_utc.isoformat()
            payload["checked_at"] = now_utc.strftime("%Y-%m-%d %H:%M:%S UTC")
            payload["cache_hit"] = False
            # 先写进程内缓存：即使没拿到写闸门，本轮统计也不会被丢弃
            _write_local_cache(cache_key, payload, ttl_seconds)
            _save_cache_payload(session, cache_key, payload, description)
        except Exception:
            # 后台刷新失败保留旧快照，下一次请求会再次触发
            if session is not None:
                try:
                    session.rollback()
                except Exception:
                    pass
        finally:
            if session is not None:
                try:
                    session.close()
                except Exception:
                    pass
            with _local_cache_guard:
                _refresh_inflight.discard(cache_key)

    thread = threading.Thread(
        target=_worker,
        name=f"public-metrics-{cache_key[-12:]}",
        daemon=True,
    )
    try:
        thread.start()
    except RuntimeError:
        with _local_cache_guard:
            _refresh_inflight.discard(cache_key)


def get_homepage_stats_snapshot(
    db: Session,
    *,
    loader: Callable[[Session], dict],
    ttl_seconds: int = PUBLIC_METRICS_CACHE_TTL_SECONDS,
) -> dict:
    local_cached = _read_local_cache(HOMEPAGE_STATS_CACHE_KEY)
    if local_cached is not None:
        return {
            **local_cached,
            "cache_hit": True,
        }

    cached = _load_cache_payload(db, HOMEPAGE_STATS_CACHE_KEY)
    if _is_cache_fresh(cached, ttl_seconds=ttl_seconds):
        _write_local_cache(HOMEPAGE_STATS_CACHE_KEY, cached, ttl_seconds)
        return {
            **cached,
            "cache_hit": True,
        }

    if cached:
        # 过期快照先返回给页面，刷新交给后台线程，请求不再同步跑聚合统计
        _schedule_snapshot_refresh(
            cache_key=HOMEPAGE_STATS_CACHE_KEY,
            loader=loader,
            ttl_seconds=ttl_seconds,
            description="前台首页聚合统计缓存",
            bind=db.get_bind(),
        )
        return {
            **cached,
            "cache_hit": True,
            "stale": True,
        }

    with _get_key_lock(HOMEPAGE_STATS_CACHE_KEY):
        local_cached = _read_local_cache(HOMEPAGE_STATS_CACHE_KEY)
        if local_cached is not None:
            return {
                **local_cached,
                "cache_hit": True,
            }

        payload = dict(loader(db) or {})
        now_utc = _now_utc()
        payload["checked_at_iso"] = now_utc.isoformat()
        payload["checked_at"] = now_utc.strftime("%Y-%m-%d %H:%M:%S UTC")
        payload["cache_hit"] = False
        _write_local_cache(HOMEPAGE_STATS_CACHE_KEY, payload, ttl_seconds)
        # 落库走独立短会话 + 写闸门，请求会话不进入写事务
        _save_cache_payload_isolated(
            db.get_bind(),
            HOMEPAGE_STATS_CACHE_KEY,
            payload,
            "前台首页聚合统计缓存",
        )
        return payload


def build_format_archive_cache_key(
    format_slug: str,
    *,
    exclude_format_ids: Iterable[int] | None = None,
) -> str:
    normalized_slug = str(format_slug or "").strip().lower() or "unknown"
    exclude_ids = sorted({int(item) for item in (exclude_format_ids or []) if int(item) > 0})
    if not exclude_ids:
        return f"{FORMAT_ARCHIVE_STATS_CACHE_PREFIX}:{normalized_slug}"
    suffix = ",".join(str(item) for item in exclude_ids)
    return f"{FORMAT_ARCHIVE_STATS_CACHE_PREFIX}:{normalized_slug}:{suffix}"


def get_format_archive_stats_snapshot(
    db: Session,
    *,
    cache_key: str,
    loader: Callable[[Session], dict],
    ttl_seconds: int = PUBLIC_METRICS_CACHE_TTL_SECONDS,
) -> dict:
    local_cached = _read_local_cache(cache_key)
    if local_cached is not None:
        return {
            **local_cached,
            "cache_hit": True,
        }

    cached = _load_cache_payload(db, cache_key)
    if _is_cache_fresh(cached, ttl_seconds=ttl_seconds):
        _write_local_cache(cache_key, cached, ttl_seconds)
        return {
            **cached,
            "cache_hit": True,
        }

    if cached:
        # 过期快照先返回给页面，刷新交给后台线程，请求不再同步跑聚合统计
        _schedule_snapshot_refresh(
            cache_key=cache_key,
            loader=loader,
            ttl_seconds=ttl_seconds,
            description="前台格式归档聚合统计缓存",
            bind=db.get_bind(),
        )
        return {
            **cached,
            "cache_hit": True,
            "stale": True,
        }

    with _get_key_lock(cache_key):
        local_cached = _read_local_cache(cache_key)
        if local_cached is not None:
            return {
                **local_cached,
                "cache_hit": True,
            }

        payload = dict(loader(db) or {})
        now_utc = _now_utc()
        payload["checked_at_iso"] = now_utc.isoformat()
        payload["checked_at"] = now_utc.strftime("%Y-%m-%d %H:%M:%S UTC")
        payload["cache_hit"] = False
        _write_local_cache(cache_key, payload, ttl_seconds)
        # 格式页冷启动的聚合最重，落库必须离开请求会话
        _save_cache_payload_isolated(
            db.get_bind(),
            cache_key,
            payload,
            "前台格式归档聚合统计缓存",
        )
        return payload


def clear_public_metrics_memory_cache() -> None:
    """清空进程内统计缓存，供配置变更与测试使用。"""
    _clear_local_cache()


def invalidate_public_metrics_cache(db: Session, *, extra_keys: List[str] | None = None) -> None:
    keys = [HOMEPAGE_STATS_CACHE_KEY]
    keys.extend(list(extra_keys or []))
    _clear_local_cache(keys)
    for cache_key in keys:
        try:
            crud_setting.delete_setting(db, cache_key)
        except Exception:
            db.rollback()
