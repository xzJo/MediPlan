# solver/ortools_model.py
from ortools.sat.python import cp_model
from typing import Dict, Tuple, List
import logging
logger = logging.getLogger(__name__)

def solve_with_cpsat(staff_list: List[dict], shift_demands: List[dict], constraints: list = None, time_limit_sec: int = 10) -> Tuple[dict, bool, dict]:
    """
    Build a simple CP-SAT model mapping staff x demand -> binary var.
    Returns (solution_assignments, feasible, debug_info)
    solution_assignments: dict key = (staffId,date,templateId) -> 0/1
    """
    model = cp_model.CpModel()
    vars_map = {}

    # create variables
    for s in staff_list:
        for d in shift_demands:
            key = (s['id'], d['date'].isoformat() if hasattr(d['date'],'isoformat') else str(d['date']), d['templateId'])
            vars_map[key] = model.NewBoolVar(f"a_{s['id']}_{d['id']}")

    # build helper structures
    helpers = {
        'dates': sorted(set(d['date'].isoformat() if hasattr(d['date'],'isoformat') else str(d['date']) for d in shift_demands)),
        'staff_map': {s['id']: s for s in staff_list},
        'template_map': {d['templateId']: d for d in shift_demands},
        'date_to_templates': {}
    }
    for d in shift_demands:
        date_iso = d['date'].isoformat() if hasattr(d['date'],'isoformat') else str(d['date'])
        helpers['date_to_templates'].setdefault(date_iso, []).append(d['templateId'])

    # coverage constraints: for each demand, sum assigned >= required
    for d in shift_demands:
        keys = [vars_map[(s['id'], d['date'].isoformat() if hasattr(d['date'],'isoformat') else str(d['date']), d['templateId'])] for s in staff_list]
        model.Add(sum(keys) >= int(d['required']))

    # unavailability: if staff unavailable for date, force var == 0
    for s in staff_list:
        # expect s to have 'unavailabilities' list of ISO dates
        unav = set(s.get('unavailabilities', []))
        for d in shift_demands:
            date_iso = d['date'].isoformat() if hasattr(d['date'],'isoformat') else str(d['date'])
            if date_iso in unav:
                model.Add(vars_map[(s['id'], date_iso, d['templateId'])] == 0)

    # constraint processing
    soft_penalties = []
    debug = {}
    if constraints:
        for c in constraints:
            add_constraint_to_model(model, vars_map, c, helpers, debug, soft_penalties)

    # objective: minimize total assignments plus penalties
    base_cost = sum(vars_map.values())
    penalty_cost = sum(soft_penalties) if soft_penalties else 0
    model.Minimize(base_cost + penalty_cost)

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit_sec
    status = solver.Solve(model)

    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        solution = {}
        for k, v in vars_map.items():
            val = solver.Value(v)
            solution[k] = int(val)
        debug.update({
            "objective": solver.ObjectiveValue(),
            "status": solver.StatusName(status),
            "translated_constraints_count": len(constraints) if constraints else 0,
            "soft_constraints": debug.get("soft_constraints", []),
            "unsupported_constraints": debug.get("unsupported_constraints", []),
            "constraints_by_type": debug.get("constraints_by_type", {})
        })
        return solution, True, debug
    else:
        debug.update({"status": solver.StatusName(status)})
        return {}, False, debug


def add_constraint_to_model(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Add a single constraint to the model based on its type and parameters.
    """
    constraint_key = constraint.get("constraintKey")
    priority = (constraint.get("priority") or "HARD").upper()
    payload = constraint.get("params") or {}
    scope = constraint.get("scope") or {}

    if not constraint_key:
        debug.setdefault("malformed_constraints", []).append(constraint.get("id"))
        return

    if constraint_key == "AVOID_DOUBLE_SHIFTS":
        _add_avoid_double_shifts(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "MAX_SHIFTS_PER_DAY":
        _add_max_shifts_per_day(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "MAX_CONSECUTIVE_DAYS":
        _add_max_consecutive_days(model, vars_map, constraint, helpers, debug, soft_penalties)
    else:
        debug.setdefault("unsupported_constraints", []).append(constraint.get("id"))

    debug.setdefault("constraints_by_type", {}).setdefault(constraint_key, 0)
    debug["constraints_by_type"][constraint_key] += 1


def _add_avoid_double_shifts(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Avoid double shifts: for each staff in scope, each date, sum shifts <= 1
    """
    priority = (constraint.get("priority") or "HARD").upper()
    scope = constraint.get("scope") or {}
    staff_ids = scope.get("staffIds", list(helpers['staff_map'].keys()))
    dates = scope.get("dates", helpers['dates'])

    for staff_id in staff_ids:
        if staff_id not in helpers['staff_map']:
            continue
        for date_iso in dates:
            if date_iso not in helpers['date_to_templates']:
                continue
            template_ids = helpers['date_to_templates'][date_iso]
            vars_for_date = [vars_map.get((staff_id, date_iso, tid), 0) for tid in template_ids]
            total_shifts = sum(vars_for_date)
            if priority == "HARD":
                model.Add(total_shifts <= 1)
            else:
                weight = constraint.get("weight", 1)
                penalty = model.NewIntVar(0, len(template_ids), f"penalty_{constraint['id']}_{staff_id}_{date_iso}")
                model.Add(total_shifts - 1 <= penalty)
                soft_penalties.append(weight * penalty)
                debug.setdefault("soft_constraints", []).append(constraint["id"])


def _add_max_shifts_per_day(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Max shifts per day: payload["maxPerDay"], for each staff in scope, each date, sum shifts <= maxPerDay
    """
    priority = (constraint.get("priority") or "HARD").upper()
    payload = constraint.get("params") or {}
    max_per_day = payload.get("maxPerDay", 1)
    scope = constraint.get("scope") or {}
    staff_ids = scope.get("staffIds", list(helpers['staff_map'].keys()))
    dates = scope.get("dates", helpers['dates'])

    for staff_id in staff_ids:
        if staff_id not in helpers['staff_map']:
            continue
        for date_iso in dates:
            if date_iso not in helpers['date_to_templates']:
                continue
            template_ids = helpers['date_to_templates'][date_iso]
            vars_for_date = [vars_map.get((staff_id, date_iso, tid), 0) for tid in template_ids]
            total_shifts = sum(vars_for_date)
            if priority == "HARD":
                model.Add(total_shifts <= max_per_day)
            else:
                weight = constraint.get("weight", 1)
                penalty = model.NewIntVar(0, len(template_ids), f"penalty_{constraint['id']}_{staff_id}_{date_iso}")
                model.Add(total_shifts - max_per_day <= penalty)
                soft_penalties.append(weight * penalty)
                debug.setdefault("soft_constraints", []).append(constraint["id"])


def _add_max_consecutive_days(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Max consecutive days: payload["maxConsecutiveDays"], for each staff, each window of max+1 days, sum assignments <= max
    """
    priority = (constraint.get("priority") or "HARD").upper()
    payload = constraint.get("params") or {}
    max_consecutive = payload.get("maxConsecutiveDays", 1)
    scope = constraint.get("scope") or {}
    staff_ids = scope.get("staffIds", list(helpers['staff_map'].keys()))

    dates = helpers['dates']
    for staff_id in staff_ids:
        if staff_id not in helpers['staff_map']:
            continue
        for i in range(len(dates) - max_consecutive):
            window_dates = dates[i:i + max_consecutive + 1]
            vars_in_window = []
            for date_iso in window_dates:
                if date_iso in helpers['date_to_templates']:
                    template_ids = helpers['date_to_templates'][date_iso]
                    vars_in_window.extend([vars_map.get((staff_id, date_iso, tid), 0) for tid in template_ids])
            total_in_window = sum(vars_in_window)
            if priority == "HARD":
                model.Add(total_in_window <= max_consecutive)
            else:
                weight = constraint.get("weight", 1)
                penalty = model.NewIntVar(0, len(vars_in_window), f"penalty_{constraint['id']}_{staff_id}_{i}")
                model.Add(total_in_window - max_consecutive <= penalty)
                soft_penalties.append(weight * penalty)
                debug.setdefault("soft_constraints", []).append(constraint["id"])
