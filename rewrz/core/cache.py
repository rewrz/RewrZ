from cachetools import cached, TTLCache
from typing import Any, Callable, Dict
import functools
import logging
import threading
import time


logger = logging.getLogger(__name__)

# A simple in-memory cache with a time-to-live of 5 minutes (300 seconds)
# This cache will store global settings to reduce database queries.
cache = TTLCache(maxsize=100, ttl=300)

# 自定义 TTL 覆盖表：cache_get 读取时按这里的过期时间判断
_custom_expiry: Dict[str, float] = {}
_custom_expiry_lock = threading.Lock()


def cache_get(key: str) -> Any:
    """
    从缓存中获取值
    
    Args:
        key: 缓存键
        
    Returns:
        缓存值，如果不存在则返回None
    """
    with _custom_expiry_lock:
        expires_at = _custom_expiry.get(key)
        if expires_at is not None and expires_at <= time.monotonic():
            _custom_expiry.pop(key, None)
            cache.pop(key, None)
            return None
    return cache.get(key)


def cache_set(key: str, value: Any, ttl: int = None) -> None:
    """
    设置缓存值
    
    Args:
        key: 缓存键
        value: 缓存值
        ttl: 过期时间（秒），如果为None则使用默认值
    """
    cache[key] = value
    with _custom_expiry_lock:
        if ttl is not None and int(ttl) > 0:
            _custom_expiry[key] = time.monotonic() + int(ttl)
        else:
            _custom_expiry.pop(key, None)


def clear_cache(key: str = None):
    """Clears a specific item from the cache or the entire cache if no key is provided."""
    with _custom_expiry_lock:
        if key:
            _custom_expiry.pop(key, None)
        else:
            _custom_expiry.clear()
    if key:
        if key in cache:
            del cache[key]
            logger.debug("Cache for key '%s' cleared.", key)
    else:
        cache.clear()
        logger.debug("All cache cleared.")


def cache_key_for_setting(key: str) -> str:
    """Generates a cache key for a specific setting."""
    return f"setting_{key}"


def cache_settings(func: Callable) -> Callable:
    """Decorator to cache the result of a function that fetches settings."""
    @functools.wraps(func)
    def wrapper(db, key):
        cache_key = cache_key_for_setting(key)
        if cache_key in cache:
            return cache[cache_key]
        result = func(db, key)
        cache[cache_key] = result
        return result
    return wrapper
