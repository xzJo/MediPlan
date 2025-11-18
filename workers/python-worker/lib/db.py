# lib/db.py
import os
import json
import psycopg2
import psycopg2.extras
from datetime import datetime
from loguru import logger
from urllib.parse import urlparse, parse_qs, urlencode, urlunparse
import uuid

def get_conn():
    """
    Read DATABASE_URL at call time so we don't depend on import ordering.
    Also supports ?schema=... by passing it via libpq options to set search_path.
    """
    # local import to avoid any import-order/namespace issues
    from urllib.parse import urlparse, parse_qs, urlencode, urlunparse

    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise RuntimeError("DATABASE_URL not set")

    # handle optional ?schema=... param (Supabase/Prisma style)
    parsed = urlparse(database_url)
    qs = parse_qs(parsed.query or "")
    schema = None
    if "schema" in qs:
        schema = qs.pop("schema")[0]
        new_query = urlencode(qs, doseq=True)
        parsed = parsed._replace(query=new_query)
        dsn = urlunparse(parsed)
    else:
        dsn = database_url

    connect_kwargs = {}
    if schema:
        connect_kwargs["options"] = f"-c search_path={schema}"

    return psycopg2.connect(dsn, cursor_factory=psycopg2.extras.RealDictCursor, **connect_kwargs)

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
                'UPDATE jobs SET status = %s, "startedAt" = now() WHERE id = %s',
                ("RUNNING", job_id)
            )
            conn.commit()

def mark_job_success(job_id: str, result_payload: dict = None):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'UPDATE jobs SET status = %s, "finishedAt" = now(), "resultPath" = %s WHERE id = %s',
                ("SUCCESS", json.dumps(result_payload) if result_payload is not None else None, job_id)
            )
            conn.commit()

def mark_job_failed(job_id: str, error_msg: str):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'UPDATE jobs SET status = %s, "finishedAt" = now(), "error" = %s WHERE id = %s',
                ("FAILED", error_msg, job_id)
            )
            conn.commit()

# ----- Schedule helpers (minimal) -----
def get_schedule_with_related(schedule_id: str):
    """
    Return a dict with schedule metadata and related minimal sets:
    - staff list
    - shift_demands
    - dynamic_constraints
    """
    with get_conn() as conn:
        with conn.cursor() as cur:
            # schedule meta
            cur.execute('SELECT * FROM schedules WHERE id = %s', (schedule_id,))
            schedule = cur.fetchone()

            # staff: quoted identifier "hospitalId"
            cur.execute('SELECT * FROM staff WHERE "hospitalId" = %s', (schedule['hospitalId'],))
            staff = cur.fetchall()

            # shift_demands for schedule date range and department
            cur.execute("""
                SELECT sd.*
                FROM shift_demands sd
                WHERE sd."hospitalId" = %s AND sd."departmentId" = %s
                  AND sd."date" BETWEEN %s AND %s
                ORDER BY sd."date"
            """, (schedule['hospitalId'], schedule['departmentId'], schedule['startDate'], schedule['endDate']))
            shift_demands = cur.fetchall()

            # constraints
            cur.execute('SELECT * FROM dynamic_constraints WHERE "scheduleId" = %s', (schedule_id,))
            constraints = cur.fetchall()

            return {
                "schedule": schedule,
                "staff": staff,
                "shift_demands": shift_demands,
                "constraints": constraints
            }

def create_schedule_version(schedule_id: str, assignments: list, objective: float = None, logs: str = None):
    """
    Create a schedule_versions row and insert assignments pointing to it.
    This function explicitly generates an `id` to avoid relying on a DB default.
    """
    with get_conn() as conn:
        with conn.cursor() as cur:
            sv_id = uuid.uuid4().hex  # generate a unique string id (defensive)
            logs_json = json.dumps(logs) if logs is not None else None

            cur.execute(
                """
                INSERT INTO schedule_versions (
                  id,
                  "scheduleId",
                  "name",
                  "createdBy",
                  "createdAt",
                  "objectiveValue",
                  "solverLogs",
                  "isPublished"
                )
                VALUES (%s, %s, %s, %s, now(), %s, %s, %s)
                RETURNING id
                """,
                (
                    sv_id,
                    schedule_id,
                    f"auto-{datetime.utcnow().isoformat()}",
                    None,                # createdBy (keep None if unknown)
                    objective,
                    logs_json,
                    False                # isPublished default
                )
            )
            sv = cur.fetchone()
            if not sv:
                raise RuntimeError("Failed to create schedule_version")
            # Note: sv_id should equal sv['id']
            # Bulk insert assignments (if any)
            if assignments:
                values_sql = ",".join(
                    cur.mogrify('(%s,%s,%s,%s,%s,%s,%s)', (
                        a.get('id') or None,
                        a['hospitalId'],
                        a['staffId'],
                        a['date'],
                        a['templateId'],
                        a['departmentId'],
                        sv_id
                    )).decode('utf-8') for a in assignments
                )
                cur.execute(
                    'INSERT INTO assignments ("id","hospitalId","staffId","date","templateId","departmentId","scheduleVersionId") VALUES ' + values_sql
                )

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
