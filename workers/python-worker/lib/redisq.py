# lib/redisq.py
import os
import json
import redis
from typing import Optional, Dict, Any

# Read Redis URL from environment – no localhost fallback in prod
REDIS_URL = os.getenv("REDIS_URL")

if not REDIS_URL:
    raise RuntimeError(
        "REDIS_URL is not set. Please define REDIS_URL in your environment "
        "or in workers/python-worker/.env (and in your Next.js .env.local if needed)."
    )

def get_redis() -> redis.Redis:
    """
    Return a Redis client using the REDIS_URL from the environment.
    decode_responses=True so we get str instead of bytes.
    """
    return redis.from_url(REDIS_URL, decode_responses=True)

def enqueue_job(r: redis.Redis, queue_name: str, job_meta: Dict[str, Any]) -> None:
    payload = json.dumps(job_meta)
    r.lpush(queue_name, payload)

def pop_job_blocking(
    r: redis.Redis,
    queue_name: str,
    timeout: int = 5
) -> Optional[Dict[str, Any]]:
    item = r.brpop(queue_name, timeout=timeout)
    if not item:
        return None
    _, payload = item
    try:
        return json.loads(payload)
    except json.JSONDecodeError:
        # malformed payload — log and continue
        print(f"[redisq] invalid JSON payload popped from {queue_name}: {payload}")
        return None
