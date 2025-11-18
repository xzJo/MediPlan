# solver/greedy_sim.py
from typing import List, Tuple
from lib.models import Staff, ShiftDemand
from collections import defaultdict
import logging

logger = logging.getLogger(__name__)

def greedy_assign(staff_list: List[Staff], shift_demands: List[ShiftDemand], constraints: list = None):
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

    # convert staff_list to mapping for quick access
    staff_map = {s.id: s for s in staff_list}
    # iterate demands in order
    for d in shift_demands:
        # keep the raw date object from DB
        demand_date = d['date']

        # normalize to ISO string only for logging / storing in assignments
        date_iso = demand_date.isoformat() if hasattr(demand_date, 'isoformat') else str(demand_date)

        # collect available staff using the raw date (StaffObj.is_available handles date/datetime/str)
        available = [s for s in staff_list if s.is_available(demand_date, d['templateId'])]

        # sort by current assignment count (least first)
        available.sort(key=lambda s: assigned_count[s.id])

        if len(available) < d['required']:
            logs.append(
                f"Insufficient staff for demand {d['id']} on {date_iso}: "
                f"required {d['required']} available {len(available)}"
            )
            # assign as many as possible

        # assign up to required
        for i in range(min(d['required'], len(available))):
            s = available[i]
            assignments.append({
                "hospitalId": d['hospitalId'],
                "staffId": s.id,
                "date": date_iso,          # keep this as ISO for DB insert
                "templateId": d['templateId'],
                "departmentId": d['departmentId'],
            })
            assigned_count[s.id] += 1


    feasible = all(
        sum(1 for a in assignments if a['date'] == (d['date'].isoformat() if hasattr(d['date'],'isoformat') else str(d['date'])) and a['templateId'] == d['templateId']) >= d['required']
        for d in shift_demands
    )
    return assignments, feasible, {"logs": logs, "assigned_count": dict(assigned_count)}
