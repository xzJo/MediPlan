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

    # objective: minimize total assignments (simple proxy)
    model.Minimize(sum(vars_map.values()))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit_sec
    status = solver.Solve(model)

    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        solution = {}
        for k, v in vars_map.items():
            val = solver.Value(v)
            solution[k] = int(val)
        debug = {"objective": solver.ObjectiveValue(), "status": solver.StatusName(status)}
        return solution, True, debug
    else:
        return {}, False, {"status": solver.StatusName(status)}
