# lib/redisq.py
import os
import json
import redis
from typing import Optional

REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")

def get_redis():
    return redis.from_url(REDIS_URL, decode_responses=True)

def enqueue_job(r, queue_name: str, job_meta: dict):
    payload = json.dumps(job_meta)
    r.lpush(queue_name, payload)

def pop_job_blocking(r, queue_name: str, timeout: int = 5) -> Optional[dict]:
    # BRPOP returns tuple (queue, payload) or None
    item = r.brpop(queue_name, timeout=timeout)
    if not item:
        return None
    _, payload = item
    return json.loads(payload)
