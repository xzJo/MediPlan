# jobs/verify_constraints.py
from typing import Dict, List, Set, Tuple, Any
from datetime import datetime
import json

from loguru import logger
from ortools.sat.python import cp_model

from lib import db
from solver.conflict_detector import detect_constraint_conflicts


def _safe_json_load(value: Any) -> Any:
    """If value is a JSON string, parse it; otherwise return as-is."""
    if isinstance(value, str):
        try:
            return json.loads(value)
        except Exception:
            return value
    return value


def _summarize_conflict_for_constraint(
    conflict: dict,
    cid: str,
    id_to_full: Dict[str, dict],
    staff_rows: List[dict], 
) -> str:
    """
    Turn a low-level conflict into a short, user-friendly message
    for a single constraint. Max 2 sentences.
    """
    c_type = conflict.get("type")

    # 1) Forbid vs Limit on template
    if c_type == "avoid_vs_limit_on_template":
        return (
            "This rule contradicts another constraint. "
            "You cannot simultaneously require and forbid staff on the same shift."
        )

    # 2) Force/limit vs unavailability
    if c_type == "force_vs_unavailability":
        return (
            "This rule attempts to schedule staff during their leaves or time-off. "
            "Please ensure staff are available before mandating they work."
        )

    # 3) Min > Max shifts per week
    if c_type == "min_greater_than_max":
        return (
            "The minimum required weekly shifts is higher than the maximum limit allowed. "
            "Please adjust so the minimum is less than or equal to the maximum."
        )

    # 4) Avoid vs Require staff pairs
    if c_type == "avoid_vs_require_staff_pair":
        return (
            "This rule conflicts with another constraint. "
            "You cannot simultaneously require specific staff to work together and forbid them from doing so."
        )

    # 5) Min > Max skill coverage
    if c_type == "min_greater_than_max_skill_coverage":
        return (
            "The required minimum staffing level exceeds the maximum limit allowed. "
            "Please adjust your coverage rules so the minimum is lower than the maximum."
        )

    # Fallback
    return (
        "This constraint conflicts with other rules you have entered. "
        "Please review this rule and any related rules that might overlap."
    )


def handle_verify_constraints_batch(payload: dict):
    schedule_id = payload.get("scheduleId")
    constraint_ids = payload.get("constraintIds") 
    triggered_by_user_id = payload.get("triggeredByUserId")

    logger.info(
        f"Starting batch verification for schedule {schedule_id}, "
        f"constraint_ids={constraint_ids}, triggered_by={triggered_by_user_id}"
    )

    payload_data = db.get_schedule_with_related(schedule_id)
    staff_rows = payload_data["staff"]
    shift_demands = payload_data["shift_demands"]
    all_constraints = payload_data["constraints"]

    id_to_full: Dict[str, dict] = {c["id"]: c for c in all_constraints}

    # If caller did not supply constraint_ids, default to: all NON-APPLIED constraints
    if not constraint_ids:
        constraint_ids = [
            c["id"]
            for c in all_constraints
            if c.get("status") in ("ERROR", "VERIFIED", "PENDING")
        ]
        logger.info(
            f"No constraint_ids provided – defaulting to all non-APPLIED "
            f"constraints: {constraint_ids}"
        )

    # Candidate dynamic constraints = exactly the ones we are verifying
    raw_candidates = [c for c in all_constraints if c["id"] in constraint_ids]

    logger.info(
        f"DEBUG: processed raw_candidates count = {len(raw_candidates)}, "
        f"ids={[c['id'] for c in raw_candidates]}"
    )

    # Flatten jsonPayload into a simpler constraint dict used by the detector / solver
    candidates: List[dict] = []
    for c in raw_candidates:
        constraint_data: Dict[str, Any] = {
            "id": c["id"],
            "scheduleId": c["scheduleId"],
            "status": c["status"],
            "createdAt": c.get("createdAt"),
            "updatedAt": c.get("updatedAt"),
        }

        jp = _safe_json_load(c.get("jsonPayload"))
        if isinstance(jp, dict):
            # merge structured payload (so conflict_detector sees params/scope)
            constraint_data.update(jp)

        if "constraintKey" in c:
            constraint_data["constraintKey"] = c["constraintKey"]
        if "priority" in c:
            constraint_data["priority"] = c["priority"]
        if "description" in c:
            constraint_data["description"] = c["description"]

        candidates.append(constraint_data)

    logger.info(f"DEBUG: processed candidates count = {len(candidates)}")

    # Already APPLIED dynamic constraints (not used yet in the model, but logged)
    applied_constraints = [c for c in all_constraints if c["status"] == "APPLIED"]
    if applied_constraints:
        logger.info(
            f"Found {len(applied_constraints)} already APPLIED constraints "
            "(not used in verification yet)."
        )

    # Unavailability index
    unavailabilities = payload_data["unavailabilities"]
    unavailability_index = {
        (
            u["staffId"],
            u["date"].isoformat() if hasattr(u["date"], "isoformat") else str(u["date"]),
            u.get("templateId"),
        )
        for u in unavailabilities
    }
    logger.info(f"Unavailability index: {unavailability_index}")
    schedule_range = {"shift_demands": shift_demands}

    # -------- 1) Logical conflict detection (independent of solver) --------
    logger.info(
        f"Running conflict detection for schedule_id={schedule_id}, "
        f"constraint_count={len(candidates)}, "
        f"unavailability_count={len(unavailability_index)}, "
        f"staff_count={len(staff_rows)}"
    )

    # DEBUG: Log inputs to conflict detector
    logger.info(f"DEBUG: candidates ids and keys: {[(c.get('id'), c.get('constraintKey')) for c in candidates]}")
    logger.info(f"DEBUG: unavailability_index sample: {list(unavailability_index)[:5] if unavailability_index else 'empty'}")
    logger.info(f"DEBUG: shift_demands sample: {[(d.get('date'), d.get('templateId')) for d in shift_demands[:5]] if shift_demands else 'empty'}")
    logger.info(f"DEBUG: staff_rows ids: {[s.get('id') for s in staff_rows[:5]] if staff_rows else 'empty'}")

    conflicts = detect_constraint_conflicts(
        constraints=candidates,
        unavailability_index=unavailability_index,
        schedule_range=schedule_range,
        staff_rows=staff_rows,
    )

    conflict_ids: Set[str] = set()
    conflict_messages: Dict[str, Set[str]] = {}

    for conflict in conflicts:
        for cid in conflict.get("constraintIds", []):
            msg = _summarize_conflict_for_constraint(
                conflict, cid, id_to_full, staff_rows
            )
            if not msg:
                continue
            conflict_ids.add(cid)
            if cid not in conflict_messages:
                conflict_messages[cid] = set()
            conflict_messages[cid].add(msg)

    logger.info(
        f"Conflict detection summary: total_conflicts={len(conflicts)}, "
        f"conflicting_constraint_ids={list(conflict_ids)}"
    )

    # Only non-conflicting constraints go into CP-SAT verification
    solver_candidates = [c for c in candidates if c["id"] not in conflict_ids]
    logger.info(
        "Solver candidates (non-conflicting constraints) count="
        f"{len(solver_candidates)}"
    )

    # -------- 2) Build CP-SAT model (simplified) --------
    model = cp_model.CpModel()
    vars_map: Dict[Tuple[str, str, str], cp_model.IntVar] = {}

    # Decision vars: x[staff, date, template]
    for s in staff_rows:
        for d in shift_demands:
            date_iso = (
                d["date"].isoformat()
                if hasattr(d["date"], "isoformat")
                else str(d["date"])
            )
            key = (s["id"], date_iso, d["templateId"])
            vars_map[key] = model.NewBoolVar(f"x_{s['id']}_{d['id']}")

    # Basic coverage constraints
    for d in shift_demands:
        date_iso = (
            d["date"].isoformat()
            if hasattr(d["date"], "isoformat")
            else str(d["date"])
        )
        keys = [
            vars_map[(s["id"], date_iso, d["templateId"])]
            for s in staff_rows
        ]
        model.Add(sum(keys) >= int(d["required"]))

    # Unavailabilities -> hard 0
    for s in staff_rows:
        unav = set(s.get("unavailabilities", []))
        for d in shift_demands:
            date_iso = (
                d["date"].isoformat()
                if hasattr(d["date"], "isoformat")
                else str(d["date"])
            )
            if date_iso in unav:
                model.Add(vars_map[(s["id"], date_iso, d["templateId"])] == 0)

    # Penalty vars for solver candidates (placeholder: always satisfied)
    penalties: Dict[str, Tuple[cp_model.IntVar, int]] = {}
    objective_terms = []

    for c in solver_candidates:
        priority = c.get("priority", "SOFT")
        weight = 1000 if str(priority).upper() == "HARD" else 100

        penalty_var = model.NewBoolVar(f"penalty_{c['id']}")
        model.Add(penalty_var == 0)

        penalties[c["id"]] = (penalty_var, weight)
        objective_terms.append(weight * penalty_var)

    if objective_terms:
        model.Minimize(sum(objective_terms))
    else:
        model.Minimize(0)

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 30
    status = solver.Solve(model)

    now = datetime.utcnow().isoformat()
    results: List[dict] = []

    # -------- 3) Map solver result -> statuses for non-conflicting constraints --------
    if solver_candidates:
        if status in (cp_model.INFEASIBLE, cp_model.MODEL_INVALID):
            for c in solver_candidates:
                results.append(
                    {
                        "id": c["id"],
                        "status": "ERROR",
                        "jsonPayload": {
                            "verificationMessage": (
                                "Unable to create a valid schedule with this rule. "
                                "The combination of all constraints makes scheduling impossible. "
                                "Try relaxing some requirements."
                            ),
                            "verifiedAt": now,
                        },
                    }
                )
        else:
            for c in solver_candidates:
                penalty_var, _ = penalties[c["id"]]
                penalty_value = solver.Value(penalty_var)

                if penalty_value == 0:
                    results.append(
                        {
                            "id": c["id"],
                            "status": "VERIFIED",
                            "jsonPayload": {
                                "verificationMessage": (
                                    "No conflicts detected. This rule can be applied to your schedule."
                                ),
                                "verifiedAt": now,
                            },
                        }
                    )
                else:
                    priority = c.get("priority", "SOFT")
                    if str(priority).upper() == "HARD":
                        message = (
                            "This mandatory rule cannot be satisfied without breaking "
                            "other essential scheduling requirements. Please review and adjust."
                        )
                    else:
                        message = (
                            "This preference cannot be fully satisfied due to conflicts with "
                            "other rules or scheduling requirements. It may be partially applied."
                        )

                    results.append(
                        {
                            "id": c["id"],
                            "status": "ERROR",
                            "jsonPayload": {
                                "verificationMessage": message,
                                "verifiedAt": now,
                            },
                        }
                    )

    # -------- 4) Mark conflicting constraints as ERROR with summarised messages --------
    for cid in conflict_ids:
        messages = sorted(conflict_messages.get(cid) or [])
        combined = (
            " ".join(messages)
            if messages
            else "This rule conflicts with other rules in your schedule."
        )

        results.append(
            {
                "id": cid,
                "status": "ERROR",
                "jsonPayload": {
                    "verificationMessage": combined,
                    "verifiedAt": now,
                },
            }
        )

    logger.info(
    "[VERIFY-V4] About to update constraints: %s",
    [
        {
            "id": r["id"],
            "status": r["status"],
            "msg": r["jsonPayload"]["verificationMessage"],
        }
        for r in results
    ],
)

    # Persist all updates
    if results:
        db.update_constraints_batch(results)

    return {
        "status": "completed_with_conflicts" if conflicts else "completed",
        "results": results,
        "conflicts": conflicts,
    }
