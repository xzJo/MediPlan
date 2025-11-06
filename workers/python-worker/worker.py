import redis
import time
from jobs.generate_baseline import generate_baseline_job
from jobs.verify_constraints import verify_constraints_job
from jobs.apply_constraints import apply_constraints_job

r = redis.Redis(host='localhost', port=6379, db=0)

while True:
    job_data = r.lpop('schedule_jobs')
    if not job_data:
        time.sleep(1)
        continue

    job = parse_job(job_data)
    try:
        if job['type'] == 'GENERATE_BASELINE':
            generate_baseline_job(job)
        elif job['type'] == 'VERIFY_CONSTRAINTS':
            verify_constraints_job(job)
        elif job['type'] == 'APPLY_CONSTRAINTS':
            apply_constraints_job(job)
        mark_job_success(job)
    except Exception as e:
        mark_job_failed(job, str(e))

