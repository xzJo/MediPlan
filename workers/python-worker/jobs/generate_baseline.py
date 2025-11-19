# jobs/generate_baseline.py
# This function is responsible for fetching all necessary data for a scheduling problem and 
# running a greedy simulation algorithm to create the baseline schedule.
from lib import db
from solver.greedy_sim import greedy_assign
from loguru import logger
from datetime import datetime, date

class StaffObj:
    def __init__(self, row: dict, unavail_list: list):
        """
        row: DB row dict for staff
        unavail_list: list of unavailability rows for this staff (may be empty)
        """
        self.id = row['id']
        self.hospitalId = row.get('hospitalId')
        self.departmentId = row.get('departmentId')
        self.name = row.get('name')
        self.email = row.get('email')
        # keep raw unavailabilities as list of dicts/rows
        self.unavailabilities = unavail_list or []

    def _normalize_date(self, d):
        # Accept: datetime, date, iso str
        if d is None:
            return None
        if isinstance(d, datetime):
            return d.date()
        if isinstance(d, date):
            return d
        # try parsing ISO string
        try:
            return datetime.fromisoformat(str(d)).date()
        except Exception:
            # fallback: try split (YYYY-MM-DD)
            try:
                return datetime.strptime(str(d).split('T')[0], "%Y-%m-%d").date()
            except Exception:
                return None

    def is_available(self, date_iso_or_obj, template_id):
        """
        Return False if any unavailability blocks this staff for the given date and (optionally) template.
        If unavailability.templateId is NULL -> means unavailable for whole day (all templates).
        template_id is a string/identifier used in shift_demands/shift_templates.
        date_iso_or_obj can be an ISO string or date/datetime.
        """
        # normalize date param
        if isinstance(date_iso_or_obj, str):
            try:
                dt = datetime.fromisoformat(date_iso_or_obj).date()
            except Exception:
                # fallback parse only date part
                dt = datetime.strptime(date_iso_or_obj.split('T')[0], "%Y-%m-%d").date()
        elif isinstance(date_iso_or_obj, datetime):
            dt = date_iso_or_obj.date()
        elif isinstance(date_iso_or_obj, date):
            dt = date_iso_or_obj
        else:
            return True  # can't parse the date -> assume available to avoid false-negative

        for u in self.unavailabilities:
            u_date = self._normalize_date(u.get('date') or u.get('createdAt'))
            if u_date != dt:
                continue
            # if templateId is present on the unavailability, only that shift is blocked
            u_template = u.get('templateId')
            if u_template is None:
                # blocked for entire day
                return False
            # if the unavailability template equals the shift template, blocked
            if str(u_template) == str(template_id):
                return False
        return True

def generate_baseline_job(job_meta: dict):
    schedule_id = job_meta.get("scheduleId")
    # fetch schedule and related data
    payload = db.get_schedule_with_related(schedule_id)
    logger.info("Baseline generation inputs: schedule_id=%s, staff_count=%d, shift_demands_count=%d, unavailabilities_count=%d",
                schedule_id, len(payload["staff"]), len(payload["shift_demands"]), len(payload.get("unavailabilities", [])))
    logger.info("Schedule date range: start=%s, end=%s", payload["schedule"]["startDate"], payload["schedule"]["endDate"])
    staff_rows = payload["staff"]
    shift_demands = payload["shift_demands"]
    constraints = payload["constraints"]
    unavailabilities = payload.get("unavailabilities", [])

    # group unavailabilities by staffId for fast lookup
    unavail_by_staff = {}
    for u in unavailabilities:
        sid = u['staffId']
        unavail_by_staff.setdefault(sid, []).append(u)

    # create StaffObj instances
    staff_list = []
    for s in staff_rows:
        s_unavails = unavail_by_staff.get(s['id'], [])
        staff_list.append(StaffObj(s, s_unavails))

    assignments, feasible, logs = greedy_assign(staff_list, shift_demands, constraints, payload["schedule"])

    # write schedule version
    sv_id = db.create_schedule_version(schedule_id,  assignments, objective=None, logs=str(logs))

    # insert verification if not feasible
    if not feasible:
        for c in constraints:
            db.insert_constraint_verification(c['id'], sv_id, feasible=False, reason="Greedy infeasible", details={"logs": logs})

    return {"scheduleVersionId": sv_id, "feasible": feasible, "logs": logs}
