# solver/greedy_sim.py
from typing import List, Tuple, Dict, Set
from lib.models import Staff, ShiftDemand
from collections import defaultdict
import logging
from datetime import datetime, timedelta, date

logger = logging.getLogger(__name__)

UnavailabilityIndex = Dict[Tuple[str, date], Dict[str, any]]

def is_staff_available(staff_id: str, day: date, shift_template_id: str, unavailability_index: UnavailabilityIndex) -> bool:
    info = unavailability_index.get((staff_id, day))
    if info is None:
        return True

    if info["full_day"]:
        return False

    if shift_template_id in info["template_ids"]:
        return False

    return True

def greedy_assign(staff_list: List[dict], shift_demands: List[dict], constraints: list = None, schedule: dict = None, unavailability_index: UnavailabilityIndex = None):
    """
    Simple greedy assignment:
     - For each demand (sorted by date), pick staff available for that date.
     - Prefer staff with least assigned shifts so far.
    Returns (assignments, feasible, logs)
    assignments: list of dicts {hospitalId, staffId, date, templateId, departmentId}
    """
    assignments = []
    logs = []
    assigned_count = defaultdict(int)

    if unavailability_index is None:
        unavailability_index = {}

    # group demands by date
    demands_by_date = defaultdict(list)
    for d in shift_demands:
        demand_date = d['date']
        if hasattr(demand_date, 'date'):
            date_key = demand_date.date()
        else:
            date_key = datetime.fromisoformat(str(demand_date)).date()
        demands_by_date[date_key].append(d)

    # get schedule date range
    if schedule:
        start_date = schedule['startDate']
        end_date = schedule['endDate']
        if hasattr(start_date, 'date'):
            start = start_date.date()
        else:
            start = datetime.fromisoformat(str(start_date)).date()
        if hasattr(end_date, 'date'):
            end = end_date.date()
        else:
            end = datetime.fromisoformat(str(end_date)).date()
    else:
        # fallback: use min/max from demands
        all_dates = list(demands_by_date.keys())
        if all_dates:
            start = min(all_dates)
            end = max(all_dates)
        else:
            start = end = datetime.now().date()

    # iterate through each date in the range
    days_processed = set()
    current_date = start
    while current_date <= end:
        date_iso = current_date.isoformat()
        days_processed.add(date_iso)

        demands_for_date = demands_by_date.get(current_date, [])
        logger.info("Processing date %s: %d demands", date_iso, len(demands_for_date))

        for d in demands_for_date:
            logger.info("Processing demand: id=%s, templateId=%s, required=%d", d['id'], d['templateId'], d['required'])

            # collect available staff: available on date/template and in same department
            available = [s for s in staff_list if is_staff_available(s['id'], current_date, d['templateId'], unavailability_index) and s['departmentId'] == d['departmentId']]
            logger.info("Available staff for demand %s: %d", d['id'], len(available))

            # sort by current assignment count (least first)
            available.sort(key=lambda s: assigned_count[s["id"]])

            if len(available) < d['required']:
                logs.append(
                    f"Insufficient staff for demand {d['id']} on {date_iso}: "
                    f"required {d['required']} available {len(available)}"
                )
                logger.warning("Insufficient staff for demand %s: required %d, available %d", d['id'], d['required'], len(available))
                # assign as many as possible

            # assign up to required
            assigned_for_demand = 0
            for i in range(min(d['required'], len(available))):
                s = available[i]
                assignments.append({
                    "hospitalId": d['hospitalId'],
                    "staffId": s['id'],
                    "date": date_iso,          # keep this as ISO for DB insert
                    "templateId": d['templateId'],
                    "departmentId": d['departmentId'],
                })
                assigned_count[s['id']] += 1
                assigned_for_demand += 1
            logger.info("Assigned %d for demand %s on %s", assigned_for_demand, d['id'], date_iso)

        current_date += timedelta(days=1)

    logger.info("Days iterated: %s", sorted(days_processed))
    assignments_per_day = {}
    for a in assignments:
        day = a['date']
        assignments_per_day[day] = assignments_per_day.get(day, 0) + 1
    logger.info("Assignments generated per day: %s", assignments_per_day)


    feasible = all(
        sum(1 for a in assignments if a['date'] == (d['date'].isoformat() if hasattr(d['date'],'isoformat') else str(d['date'])) and a['templateId'] == d['templateId']) >= d['required']
        for d in shift_demands
    )
    return assignments, feasible, {"logs": logs, "assigned_count": dict(assigned_count)}
