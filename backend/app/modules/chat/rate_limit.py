from collections import OrderedDict, deque
import math
import threading
import time


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter with hard LRU memory cap for M12 chat."""

    def __init__(self, *, max_keys: int = 4096) -> None:
        self._lock = threading.Lock()
        self._max_keys = max(1, max_keys)
        self._buckets: OrderedDict[str, deque[float]] = OrderedDict()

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
            if bucket is not None:
                self._buckets.move_to_end(key)
            else:
                # Enforce hard upper bound via O(1) LRU eviction so unique-IP floods cannot grow memory unboundedly.
                while len(self._buckets) >= self._max_keys:
                    self._buckets.popitem(last=False)
                bucket = deque()
                self._buckets[key] = bucket

            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= max_requests:
                retry_after = max(1, math.ceil((bucket[0] + window_seconds) - ts))
                return retry_after

            bucket.append(ts)

        return None

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


chat_rate_limiter = SlidingWindowRateLimiter()
