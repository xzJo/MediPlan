# worker.py
import os
import json
import time
import logging
from typing import Any, Dict
from pathlib import Path

from dotenv import load_dotenv 

env_path = Path(__file__).parent / ".env"
load_dotenv(dotenv_path=env_path)

from lib import redisq, db  
from loguru import logger as loguru_logger

from jobs.generate_baseline import generate_baseline_job
from jobs.verify_constraints import handle_verify_constraints_batch
from jobs.apply_constraints import apply_constraints_job

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)
logger.info(
    "Loaded .env from %s; DATABASE_URL present=%s; REDIS_URL present=%s",
    env_path,
    bool(os.getenv("DATABASE_URL")),
    bool(os.getenv("REDIS_URL")),
)

# Read env
REDIS_QUEUE = os.getenv("REDIS_QUEUE", "schedule_jobs")
POLL_SLEEP = float(os.getenv("WORKER_POLL_SLEEP", "1"))

logger.info("Worker starting, queue=%s", REDIS_QUEUE)

# Function to route the job to the correct handler based on its type
def dispatch(job_meta: Dict[str, Any]) -> Dict[str, Any]:
    job_type = job_meta.get("type")
    if job_type == "GENERATE_BASELINE":
        logger.info("job_type=GENERATE_BASELINE")
        return generate_baseline_job(job_meta)
    elif job_type == "VERIFY_CONSTRAINTS_BATCH":
        logger.info("job_type=VERIFY_CONSTRAINTS_BATCH")
        return handle_verify_constraints_batch(job_meta.get("payload", {}))
    elif job_type == "APPLY_CONSTRAINTS":
        logger.info("job_type=APPLY_CONSTRAINTS")
        return apply_constraints_job(job_meta)
    else:
        raise ValueError(f"unknown job type: {job_type}")

def main() -> None:
    # ✅ redisq.get_redis() now uses REDIS_URL loaded from .env
    r = redisq.get_redis()

    while True:
        try:
            payload = redisq.pop_job_blocking(r, REDIS_QUEUE, timeout=5)

            if not payload:
                time.sleep(POLL_SLEEP)
                continue

            job_meta = payload
            job_id = job_meta.get("jobId")
            logger.info("Picked job id=%s type=%s", job_id, job_meta.get("type"))
            logger.info(job_meta)

            db.mark_job_running(job_id)

            try:
                result = dispatch(job_meta)
                logger.info(
                    "Job %s result: scheduleVersionId=%s, feasible=%s, logs_count=%d",
                    job_id,
                    result.get("scheduleVersionId"),
                    result.get("feasible"),
                    len(result.get("logs", {}).get("logs", [])),
                )

                db.mark_job_success(job_id, result_payload=result)
                logger.info("Job %s success", job_id)
            except Exception as e:
                logger.exception("Job handler failed: %s", e)
                db.mark_job_failed(job_id, str(e))
        except Exception as outer:
            logger.exception("Worker main loop error: %s", outer)
            time.sleep(2)

if __name__ == "__main__":
    main()
