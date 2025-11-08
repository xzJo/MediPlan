# jobs/generate_baseline.py
# This function is responsible for fetching all necessary data for a scheduling problem and 
# running a greedy simulation algorithm to create the baseline schedule.
from lib import db
from solver.greedy_sim import greedy_assign
from loguru import logger

def generate_baseline_job(job_meta: dict):
    schedule_id = job_meta.get("scheduleId")
    created_by = job_meta.get("createdBy", "worker")
    # fetch schedule and related data
    payload = db.get_schedule_with_related(schedule_id)
    staff_rows = payload["staff"]
    shift_demands = payload["shift_demands"]
    constraints = payload["constraints"]

    # map DB rows to simple objects expected by greedy_sim
    staff_list = []
    for s in staff_rows:
        staff_list.append(type("S", (), {
            "id": s['id'],
            "hospitalId": s['hospitalId'],
            "name": s.get('name'),
            "email": s.get('email'),
            "unavailabilities": []  # extend to read from unavailabilities table if present
        })())

    assignments, feasible, logs = greedy_assign(staff_list, shift_demands, constraints)

    # write schedule version
    sv_id = db.create_schedule_version(schedule_id, created_by, assignments, objective=None, logs=str(logs))

    # insert verification if not feasible
    if not feasible:
        # for demonstration: create one verification row per constraint or one overall row
        for c in constraints:
            db.insert_constraint_verification(c['id'], sv_id, feasible=False, reason="Greedy infeasible", details={"logs": logs})

    return {"scheduleVersionId": sv_id, "feasible": feasible, "logs": logs}
