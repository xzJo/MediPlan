# jobs/apply_constraints.py
from lib import db
from solver.ortools_model import solve_with_cpsat
from solver.constraint_checker import evaluate_constraints_on_assignments
from datetime import datetime
from loguru import logger
from typing import Any, Dict, List
from jobs.generate_baseline import build_unavailability_index
from solver.greedy_sim import is_staff_available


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

    logger.info(
        "Building solver constraints from %d raw constraints: %s",
        len(raw_constraints),
        [c.get("id") for c in raw_constraints],
    )

    for row in raw_constraints:
        constraint_id = row.get("id")
        json_payload = row.get("jsonPayload") or {}

        # Prefer top-level constraintKey if present, otherwise fall back to jsonPayload
        constraint_key = row.get("constraintKey") or json_payload.get("constraintKey")
        if not constraint_key:
            logger.warning(
                "Skipping constraint %s: missing constraintKey "
                "(row.constraintKey=%s, jsonPayload.constraintKey=%s)",
                constraint_id,
                row.get("constraintKey"),
                json_payload.get("constraintKey"),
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

        logger.info(
            "Prepared solver constraint: id=%s, key=%s, priority=%s, scope_keys=%s, params_keys=%s",
            constraint_for_solver["id"],
            constraint_for_solver["constraintKey"],
            constraint_for_solver["priority"],
            list(scope.keys()),
            list(params.keys()),
        )

        solver_constraints.append(constraint_for_solver)

    # Log a concise view of what we're about to send to the solver
    logger.info("Final prepared constraints for solver (count=%d):", len(solver_constraints))
    for c in solver_constraints:
        logger.info(
            "  - id=%s, key=%s, priority=%s",
            c.get("id"),
            c.get("constraintKey"),
            c.get("priority"),
        )

    return solver_constraints


def apply_constraints_job(job_meta: dict):
    schedule_id = job_meta.get("scheduleId")
    constraint_ids = job_meta.get("payload", {}).get("constraintIds", [])
    triggered_by_user_id = job_meta.get("payload", {}).get("triggeredByUserId")

    logger.info(
        "Starting apply_constraints_job for schedule %s, triggered_by=%s, constraints=%s",
        schedule_id,
        triggered_by_user_id,
        constraint_ids,
    )

    if not schedule_id:
        logger.error("apply_constraints_job called without scheduleId in job_meta=%s", job_meta)
        return {"status": "error", "message": "Missing scheduleId"}

    # Load schedule & related data
    payload = db.get_schedule_with_related(schedule_id)
    staff_list = payload["staff"]
    shift_demands = payload["shift_demands"]
    all_constraints = payload["constraints"]

    logger.info(
        "Loaded schedule payload for %s: staff=%d, shift_demands=%d, constraints=%d",
        schedule_id,
        len(staff_list),
        len(shift_demands),
        len(all_constraints),
    )

    unavailabilities = db.get_unavailabilities_for_schedule(schedule_id)
    logger.info(
        "Unavailabilities for apply_constraints: %d",
        len(unavailabilities),
    )
    if unavailabilities:
        logger.info("Sample unavailabilities: %s", unavailabilities[:3])

    unavailability_index = build_unavailability_index(unavailabilities)
    logger.info("Built unavailability index: size=%d", len(unavailability_index))
    if unavailability_index:
        sample_keys = list(unavailability_index.keys())[:3]
        for key in sample_keys:
            val = unavailability_index[key]
            logger.info("Sample index entry: staff_id=%s, date=%s, full_day=%s, template_ids=%s", key[0], key[1].isoformat(), val['full_day'], list(val['template_ids']))

    # Get current active version (latest)
    current_version = db.get_current_schedule_version(schedule_id)
    if not current_version:
        logger.error("No current version found for schedule %s", schedule_id)
        return {"status": "error", "message": "No current schedule version"}

    logger.info(
        "Current active schedule version for %s: %s",
        schedule_id,
        current_version.get("id"),
    )

    # Filter the constraints to apply
    constraints_to_apply = [c for c in all_constraints if c["id"] in constraint_ids]

    logger.info(
        "Raw constraints to apply (from DB, count=%d): %s",
        len(constraints_to_apply),
        [
            {
                "id": c.get("id"),
                "status": c.get("status"),
                "constraintKey": c.get("constraintKey"),
            }
            for c in constraints_to_apply
        ],
    )

    if not constraints_to_apply:
        logger.warning(
            "No constraints found to apply for schedule %s with ids %s",
            schedule_id,
            constraint_ids,
        )
        return {"status": "error", "message": "No matching constraints to apply"}

    # Ensure all are still VERIFIED
    if not all(c["status"] == "VERIFIED" for c in constraints_to_apply):
        logger.error(
            "Some constraints are not VERIFIED: %s",
            [(c.get("id"), c.get("status")) for c in constraints_to_apply],
        )
        return {"status": "error", "message": "Some constraints are not VERIFIED"}

    # Load applied constraints (already APPLIED)
    applied_constraints = [c for c in all_constraints if c["status"] == "APPLIED"]

    logger.info(
        "Raw already-applied constraints (from DB, count=%d): %s",
        len(applied_constraints),
        [
            {
                "id": c.get("id"),
                "status": c.get("status"),
                "constraintKey": c.get("constraintKey"),
            }
            for c in applied_constraints
        ],
    )

    # Combine applied + to_apply, then transform to solver-friendly constraints
    combined_raw_constraints = applied_constraints + constraints_to_apply
    logger.info(
        "Combined constraints (applied + to_apply) count=%d, ids=%s",
        len(combined_raw_constraints),
        [c.get("id") for c in combined_raw_constraints],
    )

    solver_constraints = _build_solver_constraints(combined_raw_constraints)

    logger.info(
        "Invoking solver for schedule %s with %d staff, %d demands, %d constraints",
        schedule_id,
        len(staff_list),
        len(shift_demands),
        len(solver_constraints),
    )

    # Run solver with combined constraints
    solution_assignments, feasible, debug = solve_with_cpsat(
        staff_list,
        shift_demands,
        solver_constraints,
        time_limit_sec=30,
        unavailability_index=unavailability_index,
    )

    logger.info(
        "Solver completed for schedule %s: feasible=%s, assignments_keys_count=%d",
        schedule_id,
        feasible,
        len(solution_assignments),
    )

    if not feasible:
        logger.warning(
            "Solver infeasible for apply constraints on schedule %s, debug=%s",
            schedule_id,
            debug,
        )
        now = datetime.utcnow().isoformat()
        updates = []

        for c in constraints_to_apply:
            cid = c["id"]

            fulfillment_payload: Dict[str, Any] = {
                "status": "INFEASIBLE",
                "fulfilled": False,
                "violationCount": None,
                "checkedAt": now,
                "reason": "Solver could not find a feasible schedule with selected constraints",
            }

            new_payload = {
                **(c.get("jsonPayload") or {}),
                "fulfillment": fulfillment_payload,
            }

            logger.info(
                "Updating constraint %s with infeasible fulfillment payload",
                cid,
            )

            updates.append(
                {
                    "id": cid,
                    "status": "VERIFIED",
                    "jsonPayload": new_payload,
                }
            )

        if updates:
            db.update_constraints_batch(updates)

        return {
            "status": "infeasible",
            "message": "Solver could not find feasible schedule with applied constraints",
            "appliedCount": 0,
        }

    # Feasible: convert solution to assignments list
    assignments: List[Dict[str, Any]] = []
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
            day = datetime.fromisoformat(date_str).date()
            if not is_staff_available(staff_id, day, template_id, unavailability_index):
                logger.error("ERROR: Solver assigned unavailable staff %s to shift on %s for template %s", staff_id, date_str, template_id)

    # Safety check: remove any assignments where staff is unavailable
    filtered_assignments = []
    for a in assignments:
        day = datetime.fromisoformat(a['date']).date()
        if is_staff_available(a['staffId'], day, a['templateId'], unavailability_index):
            filtered_assignments.append(a)
        else:
            logger.warning("Removed unavailable assignment: staff %s on %s for %s", a['staffId'], a['date'], a['templateId'])
    assignments = filtered_assignments

    logger.info(
        "Creating new schedule version for schedule %s with %d assignments",
        schedule_id,
        len(assignments),
    )

    # Create new schedule version
    new_version_id = db.create_schedule_version(
        schedule_id,
        assignments,
        objective=None,
        logs=str(debug),
    )

    logger.info(
        "Created new schedule version %s for schedule %s",
        new_version_id,
        schedule_id,
    )

    # Evaluate constraints fulfillment on the new assignments
    logger.info(
        "Evaluating constraint fulfillment for schedule %s on version %s; combined_raw_constraints=%s",
        schedule_id,
        new_version_id,
        [c.get("id") for c in combined_raw_constraints],
    )

    evaluation_results = evaluate_constraints_on_assignments(
        assignments, combined_raw_constraints, staff_list, shift_demands
    )

    logger.info(
        "Constraint evaluation results (count=%d): %s",
        len(evaluation_results),
        evaluation_results,
    )

    # Insert constraint verifications for this schedule version
    for cid, result in evaluation_results.items():
        feasible = result.get("fulfilled", False)
        violation_count = result.get("violation_count", 0)
        reason = f"Violations: {violation_count}" if violation_count > 0 else None
        db.insert_constraint_verification(
            dynamic_constraint_id=cid,
            schedule_version_id=new_version_id,
            feasible=feasible,
            reason=reason,
            details=result,
        )

    logger.info(
        "Inserted %d constraint verifications for schedule version %s",
        len(evaluation_results),
        new_version_id,
    )

    # Update constraints to APPLIED and link to new version
    now = datetime.utcnow().isoformat()
    updates = []

    for c in constraints_to_apply:
        cid = c["id"]
        result = evaluation_results.get(
            cid,
            {"fulfilled": False, "violation_count": 0},
        )

        violation_count = int(result.get("violation_count") or 0)
        fulfilled_bool = bool(result.get("fulfilled"))

        # Map boolean + violation_count to a status enum for the frontend
        if violation_count == 0 and fulfilled_bool:
            fulfillment_status = "FULFILLED"
        elif violation_count > 0 and not fulfilled_bool:
            fulfillment_status = "UNFULFILLED"
        else:
            fulfillment_status = "UNKNOWN"

        logger.info(
            "Constraint %s evaluation -> fulfilled=%s, violation_count=%d, mapped_status=%s",
            cid,
            fulfilled_bool,
            violation_count,
            fulfillment_status,
        )

        fulfillment_payload: Dict[str, Any] = {
            "status": fulfillment_status,
            "checkedAt": now,
            "scheduleVersionId": new_version_id,
            "violationCount": violation_count,
        }

        new_payload = {
            **(c.get("jsonPayload") or {}),
            "appliedAt": now,
            "appliedOnVersionId": new_version_id,
            "fulfillment": fulfillment_payload,
        }

        logger.info(
            "Updating constraint %s to APPLIED with jsonPayload.fulfillment=%s",
            cid,
            fulfillment_payload,
        )

        updates.append(
            {
                "id": cid,
                "status": "APPLIED",
                "jsonPayload": new_payload,
            }
        )

    logger.info(
        "Updating %d constraints to APPLIED for schedule %s",
        len(updates),
        schedule_id,
    )
    db.update_constraints_batch(updates)

    logger.info(
        "Applied constraints successfully for schedule %s, new version: %s",
        schedule_id,
        new_version_id,
    )

    return {
        "scheduleVersionId": new_version_id,
        "feasible": True,
        "appliedCount": len(constraint_ids),
    }
