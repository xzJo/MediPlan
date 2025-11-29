# jobs/generate_baseline.py
# This function is responsible for fetching all necessary data for a scheduling problem and
# running a greedy simulation algorithm to create the baseline schedule.
from lib import db
from solver.greedy_sim import greedy_assign
from loguru import logger
from datetime import datetime, date
from collections import defaultdict


def build_unavailability_index(unavailabilities: list[dict]) -> dict:
    """
    Build index for quick lookup of unavailabilities.
    Key: (staff_id, date) -> {"full_day": bool, "template_ids": set[str]}
    """
    index = defaultdict(lambda: {"full_day": False, "template_ids": set()})
    for u in unavailabilities:
        staff_id = u["staff_id"]
        date_obj = u["date"]
        if isinstance(date_obj, str):
            date_obj = datetime.fromisoformat(date_obj).date()
        elif isinstance(date_obj, datetime):
            date_obj = date_obj.date()
        key = (staff_id, date_obj)
        template_id = u["template_id"]
        leave_kind = u["leave_kind"]

        if leave_kind == "FULL_DAY" or (leave_kind is None and template_id is None):
            # Full day unavailability
            index[key]["full_day"] = True
            index[key]["template_ids"] = set()  # Clear any partials
        elif leave_kind == "PARTIAL" or (leave_kind is None and template_id is not None):
            # Partial unavailability
            if not index[key]["full_day"]:  # Don't add if already full day
                index[key]["template_ids"].add(template_id)
        else:
            # Unknown case, log warning
            logger.warning(f"Unknown unavailability kind for staff {staff_id} on {date_obj}: kind={leave_kind}, template_id={template_id}")
    return dict(index)


def generate_baseline_job(job_meta: dict):
    schedule_id = job_meta.get("scheduleId")
    # fetch schedule and related data
    payload = db.get_schedule_with_related(schedule_id)
    logger.info("Baseline generation inputs: schedule_id=%s, staff_count=%d, shift_demands_count=%d",
                schedule_id, len(payload["staff"]), len(payload["shift_demands"]))
    logger.info("Schedule date range: start=%s, end=%s", payload["schedule"]["startDate"], payload["schedule"]["endDate"])
    staff_list = [dict(s) for s in payload["staff"]]
    shift_demands = payload["shift_demands"]
    constraints = payload["constraints"]

    # fetch approved unavailabilities
    approved_unavailabilities = db.get_approved_unavailabilities_for_schedule(schedule_id)
    logger.info("Approved unavailabilities count: %d", len(approved_unavailabilities))

    # build unavailability index
    unavailability_index = build_unavailability_index(approved_unavailabilities)

    assignments, feasible, logs = greedy_assign(staff_list, shift_demands, constraints, payload["schedule"], unavailability_index=unavailability_index)

    # write schedule version
    sv_id = db.create_schedule_version(schedule_id,  assignments, objective=None, logs=str(logs))

    # insert verification if not feasible
    if not feasible:
        for c in constraints:
            db.insert_constraint_verification(c['id'], sv_id, feasible=False, reason="Greedy infeasible", details={"logs": logs})

    return {"scheduleVersionId": sv_id, "feasible": feasible, "logs": logs}
