# lib/db.py
import os
import json
import psycopg2
import psycopg2.extras
from datetime import datetime
from loguru import logger

DATABASE_URL = os.getenv("DATABASE_URL")  # e.g. postgres://user:pass@host:5432/db

def get_conn():
    if not DATABASE_URL:
        raise RuntimeError("DATABASE_URL not set")
    return psycopg2.connect(DATABASE_URL, cursor_factory=psycopg2.extras.RealDictCursor)

# ----- Job helpers -----
def fetch_job(job_id: str):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM jobs WHERE id = %s", (job_id,))
            return cur.fetchone()

def mark_job_running(job_id: str):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE jobs SET status = 'RUNNING', startedAt = now() WHERE id = %s",
                (job_id,)
            )
            conn.commit()

def mark_job_success(job_id: str, result_payload: dict = None):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE jobs SET status = 'SUCCESS', finishedAt = now(), resultPath = %s WHERE id = %s",
                (json.dumps(result_payload) if result_payload is not None else None, job_id)
            )
            conn.commit()

def mark_job_failed(job_id: str, error_msg: str):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE jobs SET status = 'FAILED', finishedAt = now(), error = %s WHERE id = %s",
                (error_msg, job_id)
            )
            conn.commit()

# ----- Schedule helpers (minimal) -----
def get_schedule_with_related(schedule_id: str):
    """
    Return a dict with schedule metadata and related minimal sets:
    - staff list
    - shift_demands
    - dynamic_constraints
    Implementation uses basic SQL joins and returns python structures.
    """
    with get_conn() as conn:
        with conn.cursor() as cur:
            # schedule meta
            cur.execute("SELECT * FROM schedules WHERE id = %s", (schedule_id,))
            schedule = cur.fetchone()
            # staff
            cur.execute("SELECT * FROM staff WHERE hospitalId = %s", (schedule['hospitalId'],))
            staff = cur.fetchall()
            # shift_demands for schedule date range and department
            cur.execute("""
                SELECT sd.*
                FROM shift_demands sd
                WHERE sd.hospitalId = %s AND sd.departmentId = %s
                  AND sd.date BETWEEN %s AND %s
                ORDER BY sd.date
            """, (schedule['hospitalId'], schedule['departmentId'], schedule['startDate'], schedule['endDate']))
            shift_demands = cur.fetchall()
            # constraints
            cur.execute("SELECT * FROM dynamic_constraints WHERE scheduleId = %s", (schedule_id,))
            constraints = cur.fetchall()
            return {
                "schedule": schedule,
                "staff": staff,
                "shift_demands": shift_demands,
                "constraints": constraints
            }

def create_schedule_version(schedule_id: str, created_by: str, assignments: list, objective: float = None, logs: str = None):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                INSERT INTO schedule_versions (scheduleId, name, createdBy, createdAt, objectiveValue, solverLogs)
                VALUES (%s, %s, now(), now(), %s, %s) RETURNING id
            """, (schedule_id, f"auto-{datetime.utcnow().isoformat()}", created_by, objective, logs))
            sv = cur.fetchone()
            sv_id = sv['id']
            # bulk insert assignments
            if assignments:
                args_str = ",".join(cur.mogrify("(%s,%s,%s,%s,%s,%s,%s)", (
                    a.get('id') or None,
                    a['hospitalId'],
                    a['staffId'],
                    a['date'],
                    a['templateId'],
                    a['departmentId'],
                    sv_id
                )).decode('utf-8') for a in assignments)
                # assignments table columns: id,hospitalId,staffId,date,templateId,departmentId,scheduleVersionId
                cur.execute("INSERT INTO assignments (id,hospitalId,staffId,date,templateId,departmentId,scheduleVersionId) VALUES " + args_str)
            conn.commit()
            return sv_id

def insert_constraint_verification(dynamic_constraint_id: str, schedule_version_id: str, feasible: bool, reason: str = None, details: dict = None):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                INSERT INTO constraint_verifications (dynamicConstraintId, scheduleVersionId, feasible, reason, details, checkedAt)
                VALUES (%s, %s, %s, %s, %s, now())
            """, (
                dynamic_constraint_id,
                schedule_version_id,
                feasible,
                reason,
                json.dumps(details) if details is not None else None
            ))
            conn.commit()
