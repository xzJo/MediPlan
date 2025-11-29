# Python Worker (Mediplan)

This worker consumes jobs from Redis and runs scheduling jobs:

- GENERATE_BASELINE
- VERIFY_CONSTRAINTS
- APPLY_CONSTRAINTS

## Quick start (local)

1. Create venv and install deps:
   ```bash
   python -m venv .venv
   source .venv/bin/activate   # or .venv\Scripts\activate on Windows
   pip install -r requirements.txt
   ```
2. Provide env vars (DATABASE_URL, REDIS_URL) or run docker-compose:
   ```
   docker-compose up --build
   ```
3. Enqueue a job (example using redis-cli):
   ```
   # push a generate baseline job: job must include id, scheduleId, type
   redis-cli LPUSH schedule_jobs '{"id":"job-1","type":"GENERATE_BASELINE","scheduleId":"<schedule-id>","createdBy":"dev"}'
   ```
4. Observe worker logs.
