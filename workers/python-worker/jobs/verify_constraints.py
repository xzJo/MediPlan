# jobs/verify_constraints.py
from lib import db
from solver.greedy_sim import greedy_assign
from solver.ortools_model import solve_with_cpsat
from loguru import logger

def verify_constraints_job(job_meta: dict):
    schedule_id = job_meta.get("scheduleId")
    constraint_ids = job_meta.get("constraintIds", [])
    created_by = job_meta.get("createdBy", "worker")

    payload = db.get_schedule_with_related(schedule_id)
    staff_rows = payload["staff"]
    shift_demands = payload["shift_demands"]
    constraints = [c for c in payload["constraints"] if c['id'] in constraint_ids] if constraint_ids else payload["constraints"]

    # quick greedy pass
    staff_list = []
    for s in staff_rows:
        staff_list.append(type("S", (), {
            "id": s['id'],
            "hospitalId": s['hospitalId'],
            "name": s.get('name'),
            "email": s.get('email'),
            "unavailabilities": []
        })())
    assignments, feasible, logs = greedy_assign(staff_list, shift_demands, constraints)

    # create temp schedule version to attach verifications
    sv_id = db.create_schedule_version(schedule_id, created_by, assignments, objective=None, logs=str(logs))

    # save verification rows for each constraint
    for c in constraints:
        db.insert_constraint_verification(c['id'], sv_id, feasible=feasible, reason="greedy check", details={"logs": logs})

    # optionally try a short CP-SAT if greedy failed
    if not feasible:
        # convert staff_rows and shift_demands to dicts for ortools
        s_rows = [dict(s) if isinstance(s, dict) else {"id": s.id, "unavailabilities": s.unavailabilities} for s in staff_rows]
        sol, feasible_cpsat, debug = solve_with_cpsat(s_rows, shift_demands, constraints, time_limit_sec=5)
        # record additional verification
        db.insert_constraint_verification(None, sv_id, feasible=feasible_cpsat, reason="cpsat short", details=debug)
        return {"scheduleVersionId": sv_id, "feasible_greedy": feasible, "feasible_cpsat": feasible_cpsat, "debug": debug}

    return {"scheduleVersionId": sv_id, "feasible": feasible, "logs": logs}
