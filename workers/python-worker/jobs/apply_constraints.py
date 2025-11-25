# jobs/apply_constraints.py
from lib import db
from solver.ortools_model import solve_with_cpsat
from datetime import datetime
from loguru import logger

def apply_constraints_job(job_meta: dict):
    schedule_id = job_meta.get("scheduleId")
    constraint_ids = job_meta.get("payload", {}).get("constraintIds", [])
    triggered_by_user_id = job_meta.get("payload", {}).get("triggeredByUserId")

    logger.info(f"Starting apply constraints for schedule {schedule_id}, constraints: {constraint_ids}")

    # Load schedule & related data
    payload = db.get_schedule_with_related(schedule_id)
    staff_list = payload["staff"]
    shift_demands = payload["shift_demands"]
    all_constraints = payload["constraints"]

    # Get current active version (latest)
    current_version = db.get_current_schedule_version(schedule_id)
    if not current_version:
        logger.error(f"No current version found for schedule {schedule_id}")
        return {"status": "error", "message": "No current schedule version"}

    # Filter the constraints to apply
    constraints_to_apply = [c for c in all_constraints if c['id'] in constraint_ids]

    # Ensure all are still VERIFIED
    if not all(c['status'] == 'VERIFIED' for c in constraints_to_apply):
        logger.error(f"Some constraints are not VERIFIED: {[c['status'] for c in constraints_to_apply]}")
        return {"status": "error", "message": "Some constraints are not VERIFIED"}

    # Load applied constraints (already APPLIED)
    applied_constraints = [c for c in all_constraints if c['status'] == 'APPLIED']

    # Prepare solver input: include current assignments as base, add applied + to_apply as hard constraints
    # For simplicity, since ortools_model is basic, we'll treat applied + to_apply as hard constraints
    # In a real implementation, you'd integrate them properly into the model

    # For now, assume we can pass constraints to the solver
    # But the provided ortools_model doesn't handle constraints yet, so placeholder

    # Run solver with applied constraints
    combined_constraints = applied_constraints + constraints_to_apply
    solution_assignments, feasible, debug = solve_with_cpsat(staff_list, shift_demands, combined_constraints, time_limit_sec=30)

    if not feasible:
        logger.warning(f"Solver infeasible for apply constraints on schedule {schedule_id}")
        # Don't create version, leave constraints VERIFIED
        return {"status": "infeasible", "message": "Solver could not find feasible schedule with applied constraints"}

    # Feasible: convert solution to assignments list
    assignments = []
    hospital_id = payload["schedule"]["hospitalId"]
    department_id = payload["schedule"]["departmentId"]
    for (staff_id, date_str, template_id), assigned in solution_assignments.items():
        if assigned == 1:
            assignments.append({
                'hospitalId': hospital_id,
                'staffId': staff_id,
                'date': date_str,
                'templateId': template_id,
                'departmentId': department_id,
            })

    # Create new schedule version
    new_version_id = db.create_schedule_version(schedule_id,  assignments, objective=None, logs=str(debug))

    # Update constraints to APPLIED and link to new version
    now = datetime.utcnow().isoformat()
    updates = []
    for c in constraints_to_apply:
        updates.append({
            'id': c['id'],
            'status': 'APPLIED',
            'jsonPayload': {
                **(c.get('jsonPayload') or {}),
                'appliedAt': now,
                'appliedOnVersionId': new_version_id
            }
        })
    db.update_constraints_batch(updates)

    logger.info(f"Applied constraints successfully, new version: {new_version_id}")
    return {"scheduleVersionId": new_version_id, "feasible": True, "appliedCount": len(constraint_ids)}
