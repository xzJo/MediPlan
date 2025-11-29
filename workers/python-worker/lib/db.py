# lib/db.py
import os
import json
import psycopg2
import psycopg2.extras
from psycopg2.extras import execute_values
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
    """Call this when worker starts processing a job."""
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE jobs
                SET status = %s, "startedAt" = now()
                WHERE id = %s
                RETURNING id, status, "startedAt"
                ''',
                ("RUNNING", job_id)
            )
            row = cur.fetchone()
            conn.commit()
            return row

def mark_job_success(job_id: str, result_payload: dict | None = None):
    """Mark job success and optionally write a JSON payload into resultPath (string)."""
    with get_conn() as conn:
        with conn.cursor() as cur:
            try:
                result_text = json.dumps(result_payload) if result_payload is not None else None
            except Exception as e:
                logger.exception("Failed to json.dumps result_payload; storing as string fallback")
                result_text = str(result_payload)

            cur.execute(
                '''
                UPDATE jobs
                SET status = %s,
                    "finishedAt" = now(),
                    "resultPath" = %s,
                    "error" = NULL
                WHERE id = %s
                RETURNING id, status, "finishedAt", "resultPath", error
                ''',
                ("SUCCESS", result_text, job_id)
            )
            row = cur.fetchone()
            conn.commit()
            return row

def mark_job_failed(job_id: str, error_msg: str):
    """Mark job failed and record error message."""
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE jobs
                SET status = %s,
                    "finishedAt" = now(),
                    "error" = %s
                WHERE id = %s
                RETURNING id, status, "finishedAt", error
                ''',
                ("FAILED", error_msg, job_id)
            )
            row = cur.fetchone()
            conn.commit()
            return row

# ----- Schedule helpers (minimal) -----
def get_schedule_with_related(schedule_id: str):
    """
    Return a dict with schedule metadata and related minimal sets:
    - staff list
    - shift_demands
    - dynamic_constraints
    - unavailabilities (for schedule date range)
    """
    with get_conn() as conn:
        with conn.cursor() as cur:
            # schedule meta
            cur.execute('SELECT * FROM schedules WHERE id = %s', (schedule_id,))
            schedule = cur.fetchone()

            # staff for hospital and department
            cur.execute(
                '''
                SELECT *
                FROM staff
                WHERE "hospitalId" = %s
                  AND "departmentId" = %s
                  AND role = 'STAFF'
                ''',
                (schedule['hospitalId'], schedule['departmentId'])
            )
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

            # unavailabilities for staff in the schedule date range
            cur.execute("""
                SELECT u.*
                FROM unavailabilities u
                WHERE u."hospitalId" = %s
                  AND u."date" BETWEEN %s AND %s
                  AND u."staffId" IN (
                    SELECT id FROM staff WHERE "hospitalId" = %s
                  )
                ORDER BY u."staffId", u."date"
            """, (schedule['hospitalId'], schedule['startDate'], schedule['endDate'], schedule['hospitalId']))
            unavailabilities = cur.fetchall()

            return {
                "schedule": schedule,
                "staff": staff,
                "shift_demands": shift_demands,
                "constraints": constraints,
                "unavailabilities": unavailabilities,
            }


def get_approved_unavailabilities_for_schedule(schedule_id: str) -> list[dict]:
    """
    Fetch approved unavailabilities for a schedule.
    Includes manual unavailabilities (no leaveRequestId) and those linked to APPROVED leave requests.
    Returns list of dicts with keys: staff_id, date, template_id, leave_kind
    """
    with get_conn() as conn:
        with conn.cursor() as cur:
            # First get schedule info
            cur.execute('SELECT "hospitalId", "departmentId", "startDate", "endDate" FROM schedules WHERE id = %s', (schedule_id,))
            schedule = cur.fetchone()
            if not schedule:
                return []

            # Query unavailabilities with left join to leave_requests
            cur.execute("""
                SELECT
                    u."staffId" as staff_id,
                    u."date",
                    u."templateId" as template_id,
                    lr."kind" as leave_kind
                FROM unavailabilities u
                LEFT JOIN leave_requests lr ON u."leaveRequestId" = lr.id
                WHERE u."hospitalId" = %s
                  AND u."date" BETWEEN %s AND %s
                  AND u."staffId" IN (
                    SELECT id FROM staff WHERE "hospitalId" = %s AND "departmentId" = %s AND role = 'STAFF'
                  )
                  AND (u."leaveRequestId" IS NULL OR lr."status" = 'APPROVED')
                ORDER BY u."staffId", u."date"
            """, (schedule['hospitalId'], schedule['startDate'], schedule['endDate'], schedule['hospitalId'], schedule['departmentId']))

            rows = cur.fetchall()
            # Convert to list of dicts
            result = []
            for row in rows:
                result.append({
                    "staff_id": row['staff_id'],
                    "date": row['date'],
                    "template_id": row['template_id'],
                    "leave_kind": row['leave_kind']
                })
            return result


def create_schedule_version(schedule_id: str, assignments: list, objective: float = None, logs: str = None):
    """
    Create a schedule_versions row and insert assignments pointing to it.
    This version generates assignment IDs client-side (uuid4 hex) and inserts them explicitly,
    avoiding any dependency on DB-side defaults.
    """
    with get_conn() as conn:
        with conn.cursor() as cur:

            # 1) create schedule_version
            sv_id = uuid.uuid4().hex
            logs_json = json.dumps(logs) if logs is not None else None

            cur.execute(
                """
                INSERT INTO schedule_versions (
                  id, "scheduleId", "name", "createdBy",
                  "createdAt", "objectiveValue", "solverLogs", "isPublished"
                )
                VALUES (%s, %s, %s, %s, now(), %s, %s, %s)
                RETURNING id
                """,
                (
                    sv_id,
                    schedule_id,
                    f"auto-{datetime.utcnow().isoformat()}",
                    None,
                    objective,
                    logs_json,
                    False
                )
            )
            sv_row = cur.fetchone()
            if not sv_row:
                raise RuntimeError("Failed to create schedule_version")

            # 2) prepare assignments with generated ids
            rows = []
            for a in assignments:
                # basic validation
                if not all(k in a and a[k] is not None for k in ('hospitalId','staffId','date','templateId','departmentId')):
                    # skip any invalid row — log and continue
                    logger.warning("Skipping invalid assignment (missing required fields): %s", a)
                    continue

                assignment_id = uuid.uuid4().hex
                rows.append((
                    assignment_id,          # id
                    a['hospitalId'],
                    a['staffId'],
                    a['date'],
                    a['templateId'],
                    a['departmentId'],
                    False,                  # locked
                    None,                   # note
                    sv_id                   # scheduleVersionId
                ))

            if rows:
                execute_values(cur,
                    """
                    INSERT INTO assignments
                    (id, "hospitalId","staffId","date","templateId","departmentId","locked","note","scheduleVersionId")
                    VALUES %s
                    """,
                    rows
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

def get_current_schedule_version(schedule_id: str):
    """
    Get the latest schedule version for a schedule.
    """
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute('SELECT * FROM schedule_versions WHERE "scheduleId" = %s ORDER BY "createdAt" DESC LIMIT 1', (schedule_id,))
            return cur.fetchone()

def update_constraints_batch(results: list[dict]):
    """
    Bulk update dynamic_constraints with verification results.
    results: list of dicts with keys: id, status, jsonPayload (containing verificationMessage, verifiedAt)
    """
    if not results:
        return

    with get_conn() as conn:
        with conn.cursor() as cur:
            for r in results:
                json_payload = r.get('jsonPayload', {})
                cur.execute("""
                    UPDATE dynamic_constraints
                    SET status = %s, "jsonPayload" = "jsonPayload" || %s
                    WHERE id = %s
                """, (r['status'], json.dumps(json_payload), r['id']))
            conn.commit()
