# jobs/apply_constraints.py
from lib import db
from solver.ortools_model import solve_with_cpsat
from datetime import datetime
from loguru import logger
from typing import Any, Dict, List


def _build_solver_constraints(raw_constraints: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Transform DB constraint rows into the simplified constraint objects
    expected by the OR-Tools model.

    Expected output shape per constraint:
    {
        "id": "...",
        "constraintKey": "...",
        "priority": "HARD" | "SOFT",
        "scope": { ... },
        "params": { ... },
        "weight": <optional int/float>,
    }
    """
    solver_constraints: List[Dict[str, Any]] = []

    for row in raw_constraints:
        constraint_id = row.get("id")
        json_payload = row.get("jsonPayload") or {}

        # Prefer top-level constraintKey if present, otherwise fall back to jsonPayload
        constraint_key = row.get("constraintKey") or json_payload.get("constraintKey")
        if not constraint_key:
            logger.warning(
                f"Skipping constraint {constraint_id}: missing constraintKey "
                f"(row.constraintKey={row.get('constraintKey')}, "
                f"jsonPayload.constraintKey={json_payload.get('constraintKey')})"
            )
            continue

        scope = json_payload.get("scope") or {}
        params = json_payload.get("params") or {}
        priority = (json_payload.get("priority") or row.get("priority") or "HARD").upper()
        weight = json_payload.get("weight")

        constraint_for_solver: Dict[str, Any] = {
            "id": constraint_id,
            "constraintKey": constraint_key,
            "scope": scope,
            "params": params,
            "priority": priority,
        }
        # Only include weight key if provided
        if weight is not None:
            constraint_for_solver["weight"] = weight

        solver_constraints.append(constraint_for_solver)

    # Log a concise view of what we're about to send to the solver
    logger.info("Prepared constraints for solver:")
    for c in solver_constraints:
        logger.info(
            f"  - id={c.get('id')}, key={c.get('constraintKey')}, "
            f"priority={c.get('priority')}, "
            f"scope={c.get('scope')}, params={c.get('params')}"
        )

    return solver_constraints


def apply_constraints_job(job_meta: dict):
    schedule_id = job_meta.get("scheduleId")
    constraint_ids = job_meta.get("payload", {}).get("constraintIds", [])
    triggered_by_user_id = job_meta.get("payload", {}).get("triggeredByUserId")

    logger.info(
        f"Starting apply constraints for schedule {schedule_id}, "
        f"constraints: {constraint_ids}"
    )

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
    constraints_to_apply = [
        c for c in all_constraints if c["id"] in constraint_ids
    ]

    logger.info(
        "Raw constraints to apply (from DB): "
        f"{[{'id': c.get('id'), 'status': c.get('status'), 'constraintKey': c.get('constraintKey')} for c in constraints_to_apply]}"
    )

    # Ensure all are still VERIFIED
    if not all(c["status"] == "VERIFIED" for c in constraints_to_apply):
        logger.error(
            "Some constraints are not VERIFIED: "
            f"{[(c.get('id'), c.get('status')) for c in constraints_to_apply]}"
        )
        return {"status": "error", "message": "Some constraints are not VERIFIED"}

    # Load applied constraints (already APPLIED)
    applied_constraints = [c for c in all_constraints if c["status"] == "APPLIED"]

    logger.info(
        "Raw already-applied constraints (from DB): "
        f"{[{'id': c.get('id'), 'status': c.get('status'), 'constraintKey': c.get('constraintKey')} for c in applied_constraints]}"
    )

    # Combine applied + to_apply, then transform to solver-friendly constraints
    combined_raw_constraints = applied_constraints + constraints_to_apply
    solver_constraints = _build_solver_constraints(combined_raw_constraints)

    # Run solver with combined constraints
    solution_assignments, feasible, debug = solve_with_cpsat(
        staff_list,
        shift_demands,
        solver_constraints,
        time_limit_sec=30,
    )

    if not feasible:
        logger.warning(
            f"Solver infeasible for apply constraints on schedule {schedule_id}, "
            f"debug={debug}"
        )
        # Don't create version, leave constraints VERIFIED
        return {
            "status": "infeasible",
            "message": "Solver could not find feasible schedule with applied constraints",
        }

    # Feasible: convert solution to assignments list
    assignments = []
    hospital_id = payload["schedule"]["hospitalId"]
    department_id = payload["schedule"]["departmentId"]
    for (staff_id, date_str, template_id), assigned in solution_assignments.items():
        if assigned == 1:
            assignments.append(
                {
                    "hospitalId": hospital_id,
                    "staffId": staff_id,
                    "date": date_str,
                    "templateId": template_id,
                    "departmentId": department_id,
                }
            )

    logger.info(
        f"Creating new schedule version for schedule {schedule_id} with "
        f"{len(assignments)} assignments"
    )

    # Create new schedule version
    new_version_id = db.create_schedule_version(
        schedule_id,
        assignments,
        objective=None,
        logs=str(debug),
    )

    # Update constraints to APPLIED and link to new version
    now = datetime.utcnow().isoformat()
    updates = []
    for c in constraints_to_apply:
        updates.append(
            {
                "id": c["id"],
                "status": "APPLIED",
                "jsonPayload": {
                    **(c.get("jsonPayload") or {}),
                    "appliedAt": now,
                    "appliedOnVersionId": new_version_id,
                },
            }
        )
    db.update_constraints_batch(updates)

    logger.info(
        f"Applied constraints successfully for schedule {schedule_id}, "
        f"new version: {new_version_id}"
    )
    return {
        "scheduleVersionId": new_version_id,
        "feasible": True,
        "appliedCount": len(constraint_ids),
    }
