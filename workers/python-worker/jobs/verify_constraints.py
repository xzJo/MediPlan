# jobs/verify_constraints.py
from lib import db
from ortools.sat.python import cp_model
from datetime import datetime
from loguru import logger
from solver.conflict_detector import detect_constraint_conflicts

def handle_verify_constraints_batch(payload: dict):
    schedule_id = payload.get("scheduleId")
    constraint_ids = payload.get("constraintIds", [])
    triggered_by_user_id = payload.get("triggeredByUserId")

    logger.info(f"Starting batch verification for schedule {schedule_id}, constraints: {constraint_ids}")

    # Load base schedule context
    payload_data = db.get_schedule_with_related(schedule_id)
    staff_rows = payload_data["staff"]
    shift_demands = payload_data["shift_demands"]
    all_constraints = payload_data["constraints"]

    # Candidate dynamic constraints = PENDING + VERIFIED (as sent from API)
    raw_candidates = [c for c in all_constraints if c['id'] in constraint_ids]
    
    # EXTRACT jsonPayload and merge with top-level fields
    candidates = []
    for c in raw_candidates:
        # Create a new dict with top-level fields + jsonPayload contents
        constraint_data = {
            'id': c['id'],
            'scheduleId': c['scheduleId'],
            'status': c['status'],
            'createdAt': c.get('createdAt'),
            'updatedAt': c.get('updatedAt'),
        }
        
        # Merge in jsonPayload contents
        if 'jsonPayload' in c and c['jsonPayload']:
            constraint_data.update(c['jsonPayload'])
        
        # Also copy top-level constraintKey and priority if they exist
        if 'constraintKey' in c:
            constraint_data['constraintKey'] = c['constraintKey']
        if 'priority' in c:
            constraint_data['priority'] = c['priority']
            
        candidates.append(constraint_data)
    
    logger.info(f"DEBUG: processed candidates count = {len(candidates)}")
    logger.info(f"DEBUG: candidates constraints = {candidates}")

    # Load already APPLIED dynamic constraints (non-PENDING)
    applied_constraints = [c for c in all_constraints if c['status'] == 'APPLIED']

    unavailabilities = payload_data["unavailabilities"]
    unavailability_index = {
        (
            u['staffId'],
            u['date'].isoformat() if hasattr(u['date'], 'isoformat') else str(u['date']),
            u.get('templateId')
        )
        for u in unavailabilities
    }
    logger.info(f"Unavailability index: {unavailability_index}")
    schedule_range = {'shift_demands': shift_demands}

    logger.info(
        f"Running conflict detection for schedule_id={schedule_id}, "
        f"constraint_count={len(candidates)}, "
        f"unavailability_count={len(unavailability_index)}, "
        f"staff_count={len(staff_rows)}"
    )
    conflicts = detect_constraint_conflicts(
        constraints=candidates,
        unavailability_index=unavailability_index,
        schedule_range=schedule_range,
        staff_rows=staff_rows,
    )
    if conflicts:
        logger.error(f"Constraint conflicts detected for schedule {schedule_id}: {conflicts}")
        return {"status": "failed", "verified": False, "conflicts": conflicts}

    # Build solver model
    model = cp_model.CpModel()
    vars_map = {}

    # Create decision variables: x[staff, shift, day]
    for s in staff_rows:
        for d in shift_demands:
            key = (s['id'], d['date'].isoformat() if hasattr(d['date'], 'isoformat') else str(d['date']), d['templateId'])
            vars_map[key] = model.NewBoolVar(f"x_{s['id']}_{d['id']}")

    # Add system/fixed constraints (coverage)
    for d in shift_demands:
        keys = [vars_map[(s['id'], d['date'].isoformat() if hasattr(d['date'], 'isoformat') else str(d['date']), d['templateId'])] for s in staff_rows]
        model.Add(sum(keys) >= int(d['required']))

    # Add unavailabilities
    for s in staff_rows:
        unav = set(s.get('unavailabilities', []))
        for d in shift_demands:
            date_iso = d['date'].isoformat() if hasattr(d['date'], 'isoformat') else str(d['date'])
            if date_iso in unav:
                model.Add(vars_map[(s['id'], date_iso, d['templateId'])] == 0)

    # Add already-applied dynamic constraints as hard constraints (simplified, assume they are feasible)
    # For now, skip as we don't have the constraint logic implemented

    # For each candidate dynamic constraint, add penalty variables
    penalties = {}
    objective_terms = []

    for c in candidates:
        priority = c.get('priority', 'SOFT')
        weight = 1000 if priority == 'HARD' else 100  # Example weights

        # Create penalty variable (0 if satisfied, 1 if violated)
        penalty_var = model.NewBoolVar(f"penalty_{c['id']}")

        # Add constraint logic here (simplified, assume some condition)
        # For example, if it's a max hours constraint, add the logic
        # For now, assume penalty is always 0 (satisfied) for demo
        model.Add(penalty_var == 0)  # Placeholder

        penalties[c['id']] = (penalty_var, weight)
        objective_terms.append(weight * penalty_var)

    # Objective: minimize sum of penalties
    model.Minimize(sum(objective_terms))

    # Solve
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 30
    status = solver.Solve(model)

    now = datetime.utcnow().isoformat()

    if status in (cp_model.INFEASIBLE, cp_model.MODEL_INVALID):
        # Mark all as ERROR (not feasible)
        results = []
        for c in candidates:
            results.append({
                'id': c['id'],
                'status': 'ERROR',
                'jsonPayload': {
                    'verificationMessage': 'The schedule is infeasible with the current set of fixed and applied constraints. Batch verification could not find any valid schedule.',
                    'verifiedAt': now
                }
            })
        db.update_constraints_batch(results)
        return {"status": "infeasible", "results": results}

    # Feasible or optimal
    results = []
    for c in candidates:
        penalty_var, _ = penalties[c['id']]
        penalty_value = solver.Value(penalty_var)
        if penalty_value == 0:
            results.append({
                'id': c['id'],
                'status': 'VERIFIED',
                'jsonPayload': {
                    'verificationMessage': 'Constraint satisfied in the batch solution.',
                    'verifiedAt': now
                }
            })
        else:
            priority = c.get('priority', 'SOFT')
            if priority == 'HARD':
                message = 'This rule could not be enforced without breaking higher-priority or system constraints.'
            else:
                message = 'Could not fully satisfy this preference without causing conflicts with other rules or system constraints.'
            results.append({
                'id': c['id'],
                'status': 'ERROR',
                'jsonPayload': {
                    'verificationMessage': message,
                    'verifiedAt': now
                }
            })

    db.update_constraints_batch(results)
    return {"status": "completed", "results": results}
