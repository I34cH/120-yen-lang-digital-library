from collections import deque
import math
import threading
import time


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter for M12 chat endpoints."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = {}

    def check_and_record(
        self,
        key: str,
        *,
        max_requests: int,
        window_seconds: int,
        now: float | None = None,
    ) -> int | None:
        if max_requests <= 0 or window_seconds <= 0:
            return None

        ts = time.monotonic() if now is None else now
        cutoff = ts - window_seconds

        with self._lock:
            bucket = self._buckets.get(key)
            if bucket is None:
                bucket = deque()
                self._buckets[key] = bucket

            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= max_requests:
                retry_after = max(1, math.ceil((bucket[0] + window_seconds) - ts))
                return retry_after

            bucket.append(ts)

            # Periodic lightweight pruning to avoid unbounded memory growth under many unique IPs.
            if len(self._buckets) > 2048:
                stale_keys = [k for k, dq in self._buckets.items() if not dq or dq[-1] <= cutoff]
                for stale in stale_keys:
                    self._buckets.pop(stale, None)

        return None

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


chat_rate_limiter = SlidingWindowRateLimiter()
