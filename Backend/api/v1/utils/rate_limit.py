from datetime import datetime, timedelta
from flask import jsonify, make_response
from models import storage  

def check_daily_rate_limit(user, limit=5, window_hours=24):
    """
    Checks if a user has hit their daily limit.
    Returns None if allowed, or a 429 Response if blocked.
    """
    now = datetime.utcnow()
    if not user.daily_limit_start or (now - user.daily_limit_start) > timedelta(hours=window_hours):
        user.daily_limit_start = now
        user.daily_request_count = 0
        storage.save()
    
    if user.daily_request_count >= limit:
        reset_time = user.daily_limit_start + timedelta(hours=window_hours)
        remaining_time = reset_time - now
        hours, remainder = divmod(remaining_time.seconds, 3600)
        minutes, _ = divmod(remainder, 60)
        return make_response(jsonify({
            "error": f"Daily limit reached. Limit resets in {hours}h {minutes}m."
        }), 429)

    return None


# ─────────────────────────────────────────────────────────────────────────────
# Lightweight in-memory sliding-window rate limiter.
#
# Protects login and one-time-code endpoints from brute force. Intended for the
# single-worker gunicorn deployment; if the API is ever scaled to multiple
# workers/instances this should be backed by Redis (already available).
# ─────────────────────────────────────────────────────────────────────────────
import threading
import time
from collections import deque

_LIMIT_LOCK = threading.Lock()
_LIMIT_HITS = {}


def _client_key(prefix: str, identifier: str = "") -> str:
    """Build a limiter key from a prefix, an identifier (e.g. email), and client IP."""
    try:
        from flask import request
        forwarded = request.headers.get("X-Forwarded-For", "")
        ip = forwarded.split(",")[0].strip() if forwarded else (request.remote_addr or "unknown")
    except Exception:
        ip = "unknown"
    return f"{prefix}:{identifier}:{ip}"


def rate_limit_exceeded(key: str, limit: int, window_seconds: int):
    """
    Sliding-window limiter. Records an attempt and returns
    (exceeded: bool, retry_after_seconds: int).
    """
    now = time.time()
    with _LIMIT_LOCK:
        hits = _LIMIT_HITS.setdefault(key, deque())
        while hits and now - hits[0] > window_seconds:
            hits.popleft()
        if len(hits) >= limit:
            retry_after = int(window_seconds - (now - hits[0])) + 1
            return True, max(retry_after, 1)
        hits.append(now)
        return False, 0


def reset_rate_limit(key: str) -> None:
    with _LIMIT_LOCK:
        _LIMIT_HITS.pop(key, None)
