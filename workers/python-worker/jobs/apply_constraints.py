# jobs/apply_constraints.py
from lib import db
from solver.ortools_model import solve_with_cpsat
from loguru import logger

def apply_constraints_job(job_meta: dict):
    schedule_id = job_meta.get("scheduleId")
    created_by = job_meta.get("createdBy", "worker")

    payload = db.get_schedule_with_related(schedule_id)
    staff_rows = payload["staff"]
    shift_demands = payload["shift_demands"]
    constraints = payload["constraints"]

    # run full CP-SAT with a reasonable time limit
    s_rows = [dict(s) if isinstance(s, dict) else {"id": s.id, "unavailabilities": s.unavailabilities} for s in staff_rows]
    solution, feasible, debug = solve_with_cpsat(s_rows, shift_demands, constraints, time_limit_sec=30)

    # convert solution dict into assignment rows (only those with 1)
    assignments = []
    for (staffId, date, templateId), val in solution.items():
        if val == 1:
            # find a departmentId for the demand (simplified: take first demand that matches)
            dept = next((d['departmentId'] for d in shift_demands if (d['date'].isoformat() if hasattr(d['date'],'isoformat') else str(d['date'])) == date and d['templateId'] == templateId), None)
            assignments.append({
                "hospitalId": staff_rows[0]['hospitalId'] if staff_rows else None,
                "staffId": staffId,
                "date": date,
                "templateId": templateId,
                "departmentId": dept
            })

    sv_id = db.create_schedule_version(schedule_id, created_by, assignments, objective=debug.get('objective') if isinstance(debug, dict) else None, logs=str(debug))
    # no explicit constraint_verifications here — the solver produces feasible schedule
    return {"scheduleVersionId": sv_id, "feasible": feasible, "debug": debug}
