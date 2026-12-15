"""轻量内存滑动窗口限流器。

用于搜索、内容解锁、互动表态等公开接口按来源限流。所有桶都有容量上限与
过期清理，避免伪造来源把内存撑大；多进程部署时每个进程独立计数。
"""
from __future__ import annotations

import threading
import time
from collections import OrderedDict, deque
from typing import Deque


class SlidingWindowRateLimiter:
    """按 key 统计窗口内请求次数的滑动窗口限流器。"""

    def __init__(
        self,
        *,
        limit: int,
        window_seconds: float,
        max_keys: int = 4096,
        prune_interval_seconds: float = 60.0,
    ) -> None:
        self._limit = max(1, int(limit))
        self._window = max(1.0, float(window_seconds))
        self._max_keys = max(64, int(max_keys))
        self._prune_interval = max(1.0, float(prune_interval_seconds))
        self._buckets: "OrderedDict[str, Deque[float]]" = OrderedDict()
        self._lock = threading.Lock()
        self._last_prune = 0.0

    def _prune_locked(self, now: float) -> None:
        stale_before = now - self._window
        stale_keys = [
            key
            for key, bucket in self._buckets.items()
            if not bucket or bucket[-1] <= stale_before
        ]
        for key in stale_keys:
            self._buckets.pop(key, None)
        # 仍然超过容量上限时按最久未使用的顺序淘汰，保证内存有界
        while len(self._buckets) > self._max_keys:
            self._buckets.popitem(last=False)
        self._last_prune = now

    def allow(self, key: str) -> bool:
        """记录一次请求并返回是否放行。"""
        now = time.monotonic()
        normalized = str(key or "unknown")
        with self._lock:
            if now - self._last_prune >= self._prune_interval:
                self._prune_locked(now)
            bucket = self._buckets.get(normalized)
            if bucket is None:
                bucket = deque()
                self._buckets[normalized] = bucket
                self._buckets.move_to_end(normalized)
            else:
                self._buckets.move_to_end(normalized)
            while bucket and now - bucket[0] >= self._window:
                bucket.popleft()
            if len(bucket) >= self._limit:
                return False
            bucket.append(now)
            return True

    def retry_after(self, key: str) -> int:
        """返回距离窗口释放的等待秒数（至少 1 秒）。"""
        now = time.monotonic()
        normalized = str(key or "unknown")
        with self._lock:
            bucket = self._buckets.get(normalized)
            if not bucket:
                return 0
            while bucket and now - bucket[0] >= self._window:
                bucket.popleft()
            if len(bucket) < self._limit:
                return 0
            return max(1, int(self._window - (now - bucket[0])) + 1)
