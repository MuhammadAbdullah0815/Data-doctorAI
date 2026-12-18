from __future__ import annotations

import time
from collections import defaultdict, deque

from app.core.errors import AppError

_buckets: dict[str, deque[float]] = defaultdict(deque)


def check_rate_limit(key: str, *, limit: int, window_seconds: int) -> None:
    now = time.monotonic()
    bucket = _buckets[key]
    while bucket and now - bucket[0] > window_seconds:
        bucket.popleft()
    if len(bucket) >= limit:
        raise AppError(
            "Too many attempts. Wait a moment and try again.",
            code="rate_limited",
            status_code=429,
        )
    bucket.append(now)
