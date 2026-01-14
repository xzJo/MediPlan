# jobs/generate_baseline.py
# This function is responsible for fetching all necessary data for a scheduling problem and
# running a greedy simulation algorithm to create the baseline schedule.
from lib import db
from solver.greedy_sim import greedy_assign
from loguru import logger
from datetime import datetime, date
from collections import defaultdict
from typing import Dict, Tuple, Any
import random

UnavailabilityIndexKey = Tuple[str, date]  # (staff_id, date object)
UnavailabilityIndexVal = Dict[str, Any]

def _normalize_to_date(raw: Any) -> date:
    """
    Normalize various date representations to a date object.
    Supports date, datetime, and ISO strings.
    """
    if isinstance(raw, date) and not isinstance(raw, datetime):
        return raw
    if isinstance(raw, datetime):
        return raw.date()
    # string or something else
    return datetime.fromisoformat(str(raw).split("T")[0]).date()


def build_unavailability_index(unavailabilities: list[dict]) -> Dict[UnavailabilityIndexKey, UnavailabilityIndexVal]:
    """
    Build index for quick lookup of unavailabilities.
    Key: (staff_id, date) -> {"full_day": bool, "template_ids": set[str]}
    """
    index: Dict[UnavailabilityIndexKey, UnavailabilityIndexVal] = defaultdict(
        lambda: {"full_day": False, "template_ids": set()}
    )

    for u in unavailabilities:
        staff_id = u["staff_id"]
        day = _normalize_to_date(u["date"])
        key = (staff_id, day)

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
            logger.warning(
                "Unknown unavailability kind for staff %s on %s: kind=%s, template_id=%s",
                staff_id,
                day.isoformat(),
                leave_kind,
                template_id,
            )

    # Convert defaultdict to plain dict to avoid surprises when logging/serializing
    return {k: {"full_day": v["full_day"], "template_ids": set(v["template_ids"])} for k, v in index.items()}

def generate_baseline_job(job_meta: dict):
    schedule_id = job_meta.get("scheduleId")
    # fetch schedule and related data
    payload = db.get_schedule_with_related(schedule_id)
    logger.info("Baseline generation inputs: schedule_id=%s, staff_count=%d, shift_demands_count=%d",
                schedule_id, len(payload["staff"]), len(payload["shift_demands"]))
    logger.info("Schedule date range: start=%s, end=%s", payload["schedule"]["startDate"], payload["schedule"]["endDate"])
    staff_list = [dict(s) for s in payload["staff"]]
    random.shuffle(staff_list) 
    logger.info(staff_list[:8])
    shift_demands = payload["shift_demands"]
    constraints = payload["constraints"]

    # fetch unavailabilities
    unavailabilities = db.get_unavailabilities_for_schedule(schedule_id)
    logger.info("Unavailabilities count: %d", len(unavailabilities))
    if unavailabilities:
        logger.info("Sample unavailabilities: %s", unavailabilities[:3])

    # build unavailability index
    unavailability_index = build_unavailability_index(unavailabilities)
    logger.info("Built unavailability index: size=%d", len(unavailability_index))
    if unavailability_index:
        sample_keys = list(unavailability_index.keys())[:3]
        for key in sample_keys:
            val = unavailability_index[key]
            logger.info("Sample index entry: staff_id=%s, date=%s, full_day=%s, template_ids=%s", key[0], key[1].isoformat(), val['full_day'], list(val['template_ids']))

    assignments, feasible, logs = greedy_assign(staff_list, shift_demands, constraints, payload["schedule"], unavailability_index=unavailability_index)

    # write schedule version
    sv_id = db.create_schedule_version(schedule_id,  assignments, objective=None, logs=str(logs))

    # insert verification if not feasible
    if not feasible:
        for c in constraints:
            db.insert_constraint_verification(c['id'], sv_id, feasible=False, reason="Greedy infeasible", details={"logs": logs})

    return {"scheduleVersionId": sv_id, "feasible": feasible, "logs": logs}
