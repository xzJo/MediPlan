# solver/ortools_model.py
from ortools.sat.python import cp_model
from typing import Dict, Tuple, List, Any, Optional
from datetime import datetime, date
import logging

logger = logging.getLogger(__name__)

UnavailabilityIndex = Dict[Tuple[str, date], Dict[str, Any]]
# --------- Scope helper utilities ---------

def _compute_dow(date_iso: str) -> str:
    """Return weekday as 'MON'..'SUN' for an ISO date string."""
    try:
        # Handles "YYYY-MM-DD" and full ISO with time-part
        base = date_iso.split("T")[0]
        dt = datetime.fromisoformat(base)
    except Exception:  # very defensive – if parsing fails, default to MON
        return "MON"
    mapping = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]
    return mapping[dt.weekday()]


def _get_scoped_staff_ids(scope: dict, helpers: dict) -> List[str]:
    """
    Resolve which staff IDs this constraint applies to.
    If scope.staffIds is present, use those (filtered to existing staff).
    Otherwise, apply to all staff.
    """
    staff_ids = scope.get("staffIds")
    if staff_ids is not None:
        return [s for s in staff_ids if s in helpers["staff_map"]]
    return list(helpers["staff_map"].keys())


def _get_scoped_dates(scope: dict, helpers: dict) -> List[str]:
    """
    Resolve which dates (ISO strings) this constraint applies to,
    based on scope.startDate, scope.endDate, scope.dayOfWeek.
    If none are provided, returns all dates in the schedule.
    """
    all_dates = helpers["dates"]  # already ISO strings

    start = scope.get("startDate")
    end = scope.get("endDate")
    allowed_dow = scope.get("dayOfWeek")  # ["MON", "TUE", ...]

    result: List[str] = []
    for date_iso in all_dates:
        # filter by date range
        if start and date_iso < start:
            continue
        if end and date_iso > end:
            continue

        if allowed_dow:
            dow = helpers["date_to_dow"].get(date_iso)
            if not dow or dow not in allowed_dow:
                continue

        result.append(date_iso)

    return result


def _normalize_to_date(raw: Any) -> date:
    """
    Normalize various date representations to a date object.
    Supports date, datetime, and ISO strings.
    """
    if isinstance(raw, date) and not isinstance(raw, datetime):
        return raw
    if isinstance(raw, datetime):
        return raw.date()
    # string or something else
    return datetime.fromisoformat(str(raw).split("T")[0]).date()

# --------- Main solver entrypoint ---------
# solver/ortools_model.py
from ortools.sat.python import cp_model
from typing import Dict, Tuple, List, Any, Optional
from datetime import datetime, date
import logging

logger = logging.getLogger(__name__)

UnavailabilityIndex = Dict[Tuple[str, date], Dict[str, Any]]


# --------- Scope helper utilities ---------

def _compute_dow(date_iso: str) -> str:
    """Return weekday as 'MON'..'SUN' for an ISO date string."""
    try:
        # Handles "YYYY-MM-DD" and full ISO with time-part
        base = date_iso.split("T")[0]
        dt = datetime.fromisoformat(base)
    except Exception:  # very defensive – if parsing fails, default to MON
        return "MON"
    mapping = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]
    return mapping[dt.weekday()]


def _get_scoped_staff_ids(scope: dict, helpers: dict) -> List[str]:
    """
    Resolve which staff IDs this constraint applies to.
    If scope.staffIds is present, use those (filtered to existing staff).
    Otherwise, apply to all staff.
    """
    staff_ids = scope.get("staffIds")
    if staff_ids is not None:
        return [s for s in staff_ids if s in helpers["staff_map"]]
    return list(helpers["staff_map"].keys())


def _get_scoped_dates(scope: dict, helpers: dict) -> List[str]:
    """
    Resolve which dates (ISO strings) this constraint applies to,
    based on scope.startDate, scope.endDate, scope.dayOfWeek.
    If none are provided, returns all dates in the schedule.
    """
    all_dates = helpers["dates"]  # already ISO strings

    start = scope.get("startDate")
    end = scope.get("endDate")
    allowed_dow = scope.get("dayOfWeek")  # ["MON", "TUE", ...]

    result: List[str] = []
    for date_iso in all_dates:
        # filter by date range
        if start and date_iso < start:
            continue
        if end and date_iso > end:
            continue

        if allowed_dow:
            dow = helpers["date_to_dow"].get(date_iso)
            if not dow or dow not in allowed_dow:
                continue

        result.append(date_iso)

    return result


def _normalize_to_date(raw: Any) -> date:
    """
    Normalize various date representations to a date object.
    Supports date, datetime, and ISO strings.
    """
    if isinstance(raw, date) and not isinstance(raw, datetime):
        return raw
    if isinstance(raw, datetime):
        return raw.date()
    # string or something else
    return datetime.fromisoformat(str(raw).split("T")[0]).date()


# --------- Main solver entrypoint ---------
def solve_with_cpsat(
    staff_list: List[dict],
    shift_demands: List[dict],
    constraints: Optional[list] = None,
    time_limit_sec: int = 10,
    unavailability_index: Optional[UnavailabilityIndex] = None, # type: ignore
) -> Tuple[dict, bool, dict]:
    """
    Build a simple CP-SAT model mapping staff x demand -> binary var.
    Returns (solution_assignments, feasible, debug_info)
    solution_assignments: dict key = (staffId,date,templateId) -> 0/1
    """
    model = cp_model.CpModel()
    vars_map: Dict[Tuple[str, str, str], cp_model.IntVar] = {}

    # create variables
    for s in staff_list:
        for d in shift_demands:
            day = _normalize_to_date(d["date"])
            date_iso = day.isoformat()
            key = (s["id"], date_iso, d["templateId"])
            vars_map[key] = model.NewBoolVar(f"a_{s['id']}_{d['id']}")

    # build helper structures
    dates_set = set(
        _normalize_to_date(d["date"]).isoformat()
        for d in shift_demands
    )
    helpers: Dict[str, dict] = {
        "dates": sorted(dates_set),
        "staff_map": {s["id"]: s for s in staff_list},
        "template_map": {d["templateId"]: d for d in shift_demands},
        "date_to_templates": {},
        "date_to_dow": {},
    }
    for d in shift_demands:
        date_iso = _normalize_to_date(d["date"]).isoformat()
        helpers["date_to_templates"].setdefault(date_iso, []).append(d["templateId"])
        if date_iso not in helpers["date_to_dow"]:
            helpers["date_to_dow"][date_iso] = _compute_dow(date_iso)

    # Log key derived sets
    logger.debug(f"Derived staff IDs: {list(helpers['staff_map'].keys())}")
    logger.debug(f"Derived dates: {helpers['dates']}")
    logger.debug(f"Date to templates mapping: {helpers['date_to_templates']}")
    logger.debug(f"Date to DOW mapping: {helpers['date_to_dow']}")
    if unavailability_index is not None:
        logger.info(f"Unavailability index size: {len(unavailability_index)}")
        # log a couple of sample keys for sanity
        sample_keys = list(unavailability_index.keys())[:5]
        logger.info(f"Sample unavailability keys: {sample_keys}")

    # coverage constraints: for each demand, sum assigned >= required
    for d in shift_demands:
        date_iso = _normalize_to_date(d["date"]).isoformat()
        keys = [
            vars_map[(s["id"], date_iso, d["templateId"])]
            for s in staff_list
        ]
        logger.debug("COVERAGE: demand for date=%s, template=%s, required=%d",
                     date_iso, d["templateId"], int(d["required"]))
        model.Add(sum(keys) == int(d["required"]))

    # ---------- UNAVAILABILITY HANDLING ----------
    logger.info("Processing unavailability constraints...")
    unavailability_constraint_count = 0
    # use indexed unavailability if provided, otherwise fall back
    for s in staff_list:
        staff_id = s["id"]

        # legacy: list of date strings on staff row
        legacy_unav_dates = set(s.get("unavailabilities", []) or [])

        for d in shift_demands:
            day = _normalize_to_date(d["date"])
            date_iso = day.isoformat()
            template_id = d["templateId"]

            # structured unavailability from index
            info = (
                unavailability_index.get((staff_id, day))
                if unavailability_index is not None
                else None
            )

            if info is not None:
                # full-day block
                if info.get("full_day"):
                    logger.debug(
                        "UNAV_RULE: staff=%s date=%s template=%s -> UNAVAILABLE (INDEX FULL DAY)",
                        staff_id,
                        date_iso,
                        template_id,
                    )
                    model.Add(vars_map[(staff_id, date_iso, template_id)] == 0)
                    unavailability_constraint_count += 1
                    continue

                # partial per template
                tmpl_ids = info.get("template_ids") or set()
                if template_id in tmpl_ids:
                    logger.debug(
                        "UNAV_RULE: staff=%s date=%s template=%s -> UNAVAILABLE (INDEX PARTIAL)",
                        staff_id,
                        date_iso,
                        template_id,
                    )
                    model.Add(vars_map[(staff_id, date_iso, template_id)] == 0)
                    unavailability_constraint_count += 1
                    continue
            else:
                logger.debug("UNAV_RULE: staff=%s date=%s -> No index entry", staff_id, day)


            # fallback: date-level unavailability on staff
            if legacy_unav_dates and date_iso in legacy_unav_dates:
                logger.debug(
                    "UNAV_RULE: staff=%s date=%s template=%s -> UNAVAILABLE (LEGACY)",
                    staff_id,
                    date_iso,
                    template_id,
                )
                model.Add(vars_map[(staff_id, date_iso, template_id)] == 0)
                unavailability_constraint_count += 1
            # No unavailability rule matched for this assignment
            else:
                logger.debug(
                    "UNAV_RULE: staff=%s date=%s template=%s -> AVAILABLE",
                    staff_id,
                    date_iso,
                    template_id,
                )

    logger.info("Added %d unavailability constraints to the model", unavailability_constraint_count)

    # constraint processing
    soft_penalties: List[cp_model.IntVar] = []
    debug: Dict[str, object] = {}
    if constraints:
        for c in constraints:
            add_constraint_to_model(model, vars_map, c, helpers, debug, soft_penalties)

    # Always enforce max one shift per day per staff (hard constraint)
    for s in staff_list:
        for date_iso in helpers["dates"]:
            template_ids = helpers["date_to_templates"].get(date_iso, [])
            vars_for_date = [
                vars_map[(s["id"], date_iso, tid)]
                for tid in template_ids
                if (s["id"], date_iso, tid) in vars_map
            ]
            if vars_for_date:
                model.Add(sum(vars_for_date) <= 1)

    # Always enforce balance constraints as soft
    add_constraint_to_model(model, vars_map, {"constraintKey": "BALANCE_NIGHT_SHIFTS", "priority": "SOFT", "weight": 1, "scope": {}, "id": "always_balance_night"}, helpers, debug, soft_penalties)
    add_constraint_to_model(model, vars_map, {"constraintKey": "BALANCE_TOTAL_SHIFTS", "priority": "SOFT", "weight": 1, "scope": {}, "id": "always_balance_total"}, helpers, debug, soft_penalties)
    # objective: minimize penalties with a high weight, then total assignments
    base_cost = sum(vars_map.values())
    penalty_cost = sum(soft_penalties) if soft_penalties else 0
    model.Minimize(penalty_cost * 10000 + base_cost)

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit_sec
    status = solver.Solve(model)

    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        solution: Dict[Tuple[str, str, str], int] = {}
        for k, v in vars_map.items():
            val = solver.Value(v)
            solution[k] = int(val)
        debug.update(
            {
                "objective": solver.ObjectiveValue(),
                "status": solver.StatusName(status),
                "translated_constraints_count": len(constraints) if constraints else 0,
                "soft_constraints": debug.get("soft_constraints", []),
                "unsupported_constraints": debug.get("unsupported_constraints", []),
                "constraints_by_type": debug.get("constraints_by_type", {}),
            }
        )
        logger.info(
            "Solving completed successfully: status=%s, objective=%s",
            solver.StatusName(status),
            solver.ObjectiveValue(),
        )
        logger.info(
            "Constraints summary: total=%d, by_type=%s, soft=%d, unsupported=%d",
            len(constraints) if constraints else 0,
            debug.get("constraints_by_type", {}),
            len(debug.get("soft_constraints", [])),
            len(debug.get("unsupported_constraints", [])),
        )
        return solution, True, debug
    else:
        debug.update({"status": solver.StatusName(status)})
        logger.info(f"Solving failed: status={solver.StatusName(status)}")
        return {}, False, debug

# --------- Constraint dispatcher ---------


def add_constraint_to_model(
    model,
    vars_map,
    constraint,
    helpers,
    debug,
    soft_penalties,
):
    """
    Add a single constraint to the model based on its type and parameters.
    """
    constraint_id = constraint.get("id")
    constraint_key = constraint.get("constraintKey")
    scope = constraint.get("scope", {})
    params = constraint.get("params", {})
    logger.debug(f"Applying constraint: id={constraint_id}, constraintKey={constraint_key}, scope={scope}, params={params}")
    if not constraint_key:
        logger.debug(f"Constraint {constraint_id} classified as malformed: missing constraintKey")
        debug.setdefault("malformed_constraints", []).append(constraint_id)
        return

    if constraint_key == "AVOID_DOUBLE_SHIFTS":
        _add_avoid_double_shifts(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "MAX_SHIFTS_PER_DAY":
        _add_max_shifts_per_day(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "MAX_CONSECUTIVE_DAYS":
        _add_max_consecutive_days(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "MAX_SHIFTS_PER_WEEK":
        _add_max_shifts_per_week(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "MIN_SHIFTS_PER_WEEK":
        _add_min_shifts_per_week(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "MAX_CONSECUTIVE_NIGHT_SHIFTS":
        _add_max_consecutive_night_shifts(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "MAX_WEEKEND_SHIFTS":
        _add_max_weekend_shifts(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "FORBID_STAFF_ON_TEMPLATE":
        _add_forbid_staff_on_template(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "LIMIT_STAFF_TO_TEMPLATES":
        _add_limit_staff_to_templates(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "AVOID_STAFF_PAIR":
        _add_avoid_staff_pair(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "REQUIRE_STAFF_PAIR":
        _add_require_staff_pair(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "MIN_SKILL_COVERAGE":
        _add_min_skill_coverage(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "MAX_SKILL_COVERAGE":
        _add_max_skill_coverage(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "PREFER_OFF_DAYS":
        _add_prefer_off_days(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "PREFER_SHIFT_TYPE":
        _add_prefer_shift_type(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "BALANCE_NIGHT_SHIFTS":
        _add_balance_night_shifts(model, vars_map, constraint, helpers, debug, soft_penalties)
    elif constraint_key == "BALANCE_TOTAL_SHIFTS":
        _add_balance_total_shifts(model, vars_map, constraint, helpers, debug, soft_penalties)
    else:
        logger.debug(f"Constraint {constraint_id} classified as unsupported: constraintKey '{constraint_key}' not recognized")
        debug.setdefault("unsupported_constraints", []).append(constraint_id)
        return

    logger.info(f"Adding constraint: {constraint_key} ({constraint.get('id')})")
    debug.setdefault("constraints_by_type", {}).setdefault(constraint_key, 0)
    debug["constraints_by_type"][constraint_key] += 1



# --------- Concrete constraint implementations ---------


def _add_avoid_double_shifts(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Avoid double shifts: for each staff in scope, each date, sum shifts <= 1
    """
    priority = (constraint.get("priority") or "HARD").upper()
    scope = constraint.get("scope") or {}

    staff_ids = _get_scoped_staff_ids(scope, helpers)
    dates = _get_scoped_dates(scope, helpers)
    logger.info(f"MAX_SHIFTS_PER_DAY derived staff_ids: {staff_ids}, dates: {dates}")

    for staff_id in staff_ids:
        for date_iso in dates:
            template_ids = helpers["date_to_templates"].get(date_iso)
            if not template_ids:
                continue
            vars_for_date = [
                vars_map[(staff_id, date_iso, tid)]
                for tid in template_ids
                if (staff_id, date_iso, tid) in vars_map
            ]
            if not vars_for_date:
                continue
            total_shifts = sum(vars_for_date)
            if priority == "HARD":
                model.Add(total_shifts <= 1)
            else:
                weight = constraint.get("weight", 1)
                penalty = model.NewIntVar(
                    0,
                    len(vars_for_date),
                    f"penalty_{constraint['id']}_{staff_id}_{date_iso}",
                )
                model.Add(total_shifts - 1 <= penalty)
                soft_penalties.append(weight * penalty)
                debug.setdefault("soft_constraints", []).append(constraint["id"])


def _add_max_shifts_per_day(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Max shifts per day: params["maxPerDay"], for each staff in scope, each date, sum shifts <= maxPerDay
    """
    priority = (constraint.get("priority") or "HARD").upper()
    params = constraint.get("params") or {}
    max_per_day = params.get("maxPerDay", 1)
    scope = constraint.get("scope") or {}

    staff_ids = _get_scoped_staff_ids(scope, helpers)
    dates = _get_scoped_dates(scope, helpers)
    logger.info(f"AVOID_DOUBLE_SHIFTS derived staff_ids: {staff_ids}, dates: {dates}")

    for staff_id in staff_ids:
        for date_iso in dates:
            template_ids = helpers["date_to_templates"].get(date_iso)
            if not template_ids:
                continue
            vars_for_date = [
                vars_map[(staff_id, date_iso, tid)]
                for tid in template_ids
                if (staff_id, date_iso, tid) in vars_map
            ]
            if not vars_for_date:
                continue
            total_shifts = sum(vars_for_date)
            if priority == "HARD":
                model.Add(total_shifts <= max_per_day)
            else:
                weight = constraint.get("weight", 1)
                penalty = model.NewIntVar(
                    0,
                    len(vars_for_date),
                    f"penalty_{constraint['id']}_{staff_id}_{date_iso}",
                )
                model.Add(total_shifts - max_per_day <= penalty)
                soft_penalties.append(weight * penalty)
                debug.setdefault("soft_constraints", []).append(constraint["id"])


def _add_max_consecutive_days(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Max consecutive days: params["maxConsecutiveDays"], for each staff, each window of max+1 days, sum assignments <= max
    """
    priority = (constraint.get("priority") or "HARD").upper()
    params = constraint.get("params") or {}
    max_consecutive = params.get("maxConsecutiveDays", 1)
    scope = constraint.get("scope") or {}

    staff_ids = _get_scoped_staff_ids(scope, helpers)
    dates = helpers["dates"]  # consecutive is over the full horizon (but could also be filtered)
    logger.info(f"MAX_CONSECUTIVE_DAYS derived staff_ids: {staff_ids}, dates: {dates}")

    for staff_id in staff_ids:
        for i in range(len(dates) - max_consecutive):
            window_dates = dates[i : i + max_consecutive + 1]
            vars_in_window = []
            for date_iso in window_dates:
                template_ids = helpers["date_to_templates"].get(date_iso, [])
                for tid in template_ids:
                    key = (staff_id, date_iso, tid)
                    if key in vars_map:
                        vars_in_window.append(vars_map[key])
            if not vars_in_window:
                continue
            total_in_window = sum(vars_in_window)
            if priority == "HARD":
                model.Add(total_in_window <= max_consecutive)
            else:
                weight = constraint.get("weight", 1)
                penalty = model.NewIntVar(
                    0,
                    len(vars_in_window),
                    f"penalty_{constraint['id']}_{staff_id}_{i}",
                )
                model.Add(total_in_window - max_consecutive <= penalty)
                soft_penalties.append(weight * penalty)
                debug.setdefault("soft_constraints", []).append(constraint["id"])


def _add_max_shifts_per_week(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Max shifts per week: params["maxPerWeek"], per staff.
    Week is based on ISO calendar week derived from date.
    """
    priority = (constraint.get("priority") or "HARD").upper()
    params = constraint.get("params") or {}
    max_per_week = params.get("maxPerWeek", None)
    if max_per_week is None:
        return

    scope = constraint.get("scope") or {}
    staff_ids = _get_scoped_staff_ids(scope, helpers)
    logger.info(f"MAX_SHIFTS_PER_WEEK derived staff_ids: {staff_ids}")

    # Build week groups
    weeks_by_date: Dict[str, Tuple[int, int]] = {}
    for date_iso in helpers["dates"]:
        base = date_iso.split("T")[0]
        dt = datetime.fromisoformat(base)
        weeks_by_date[date_iso] = dt.isocalendar()[:2]  # (year, week)

    # For each staff and week, limit total shifts
    week_keys = sorted(set(weeks_by_date.values()))
    for staff_id in staff_ids:
        for year, week in week_keys:
            vars_in_week = []
            for date_iso, (y, w) in weeks_by_date.items():
                if (y, w) != (year, week):
                    continue
                template_ids = helpers["date_to_templates"].get(date_iso, [])
                for tid in template_ids:
                    key = (staff_id, date_iso, tid)
                    if key in vars_map:
                        vars_in_week.append(vars_map[key])
            if not vars_in_week:
                continue
            total_week = sum(vars_in_week)
            if priority == "HARD":
                model.Add(total_week <= max_per_week)
            else:
                weight = constraint.get("weight", 1)
                penalty = model.NewIntVar(
                    0,
                    len(vars_in_week),
                    f"penalty_{constraint['id']}_{staff_id}_{year}_{week}",
                )
                model.Add(total_week - max_per_week <= penalty)
                soft_penalties.append(weight * penalty)
                debug.setdefault("soft_constraints", []).append(constraint["id"])


def _add_min_shifts_per_week(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Min shifts per week: params["minPerWeek"], per staff, soft by default.
    """
    priority = (constraint.get("priority") or "SOFT").upper()
    params = constraint.get("params") or {}
    min_per_week = params.get("minPerWeek", None)
    if min_per_week is None:
        return

    scope = constraint.get("scope") or {}
    staff_ids = _get_scoped_staff_ids(scope, helpers)
    logger.info(f"MIN_SHIFTS_PER_WEEK derived staff_ids: {staff_ids}")

    weeks_by_date: Dict[str, Tuple[int, int]] = {}
    for date_iso in helpers["dates"]:
        base = date_iso.split("T")[0]
        dt = datetime.fromisoformat(base)
        weeks_by_date[date_iso] = dt.isocalendar()[:2]

    week_keys = sorted(set(weeks_by_date.values()))
    for staff_id in staff_ids:
        for year, week in week_keys:
            vars_in_week = []
            for date_iso, (y, w) in weeks_by_date.items():
                if (y, w) != (year, week):
                    continue
                template_ids = helpers["date_to_templates"].get(date_iso, [])
                for tid in template_ids:
                    key = (staff_id, date_iso, tid)
                    if key in vars_map:
                        vars_in_week.append(vars_map[key])
            if not vars_in_week:
                continue
            total_week = sum(vars_in_week)
            if priority == "HARD":
                model.Add(total_week >= min_per_week)
            else:
                weight = constraint.get("weight", 1)
                # penalty for being under min_per_week
                penalty = model.NewIntVar(
                    0,
                    min_per_week,
                    f"penalty_{constraint['id']}_{staff_id}_{year}_{week}",
                )
                model.Add(min_per_week - total_week <= penalty)
                soft_penalties.append(weight * penalty)
                debug.setdefault("soft_constraints", []).append(constraint["id"])


def _add_max_consecutive_night_shifts(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Max consecutive night shifts: params["maxConsecutiveNights"].
    Uses scope.shiftTemplateIds to know which templates count as 'night'.
    """
    priority = (constraint.get("priority") or "HARD").upper()
    params = constraint.get("params") or {}
    max_consec_nights = params.get("maxConsecutiveNights", None)
    if max_consec_nights is None:
        return

    scope = constraint.get("scope") or {}
    staff_ids = _get_scoped_staff_ids(scope, helpers)
    dates = helpers["dates"]
    night_template_ids = scope.get("shiftTemplateIds") or []
    logger.info(f"MAX_CONSECUTIVE_NIGHT_SHIFTS derived staff_ids: {staff_ids}, dates: {dates}, night_template_ids: {night_template_ids}")

    if not night_template_ids:
        # no explicit night templates -> nothing to enforce
        return

    for staff_id in staff_ids:
        for i in range(len(dates) - max_consec_nights):
            window_dates = dates[i : i + max_consec_nights + 1]
            vars_in_window = []
            for date_iso in window_dates:
                for tid in night_template_ids:
                    key = (staff_id, date_iso, tid)
                    if key in vars_map:
                        vars_in_window.append(vars_map[key])
            if not vars_in_window:
                continue
            total_in_window = sum(vars_in_window)
            if priority == "HARD":
                model.Add(total_in_window <= max_consec_nights)
            else:
                weight = constraint.get("weight", 1)
                penalty = model.NewIntVar(
                    0,
                    len(vars_in_window),
                    f"penalty_{constraint['id']}_{staff_id}_{i}",
                )
                model.Add(total_in_window - max_consec_nights <= penalty)
                soft_penalties.append(weight * penalty)
                debug.setdefault("soft_constraints", []).append(constraint["id"])


def _add_max_weekend_shifts(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Max weekend shifts over horizon: params["maxWeekendShifts"] per staff.
    Weekend defined by helpers.date_to_dow in {"SAT","SUN"}, unless scope.dayOfWeek is provided.
    """
    priority = (constraint.get("priority") or "HARD").upper()
    params = constraint.get("params") or {}
    max_weekend = params.get("maxWeekendShifts", None)
    if max_weekend is None:
        return

    scope = constraint.get("scope") or {}
    staff_ids = _get_scoped_staff_ids(scope, helpers)
    logger.info(f"MAX_WEEKEND_SHIFTS derived staff_ids: {staff_ids}")

    # If scope.dayOfWeek is given, treat that as weekend definition.
    allowed_dow = scope.get("dayOfWeek")
    if allowed_dow:
        weekend_dows = set(allowed_dow)
    else:
        weekend_dows = {"SAT", "SUN"}

    for staff_id in staff_ids:
        weekend_vars = []
        for date_iso in helpers["dates"]:
            dow = helpers["date_to_dow"].get(date_iso)
            if dow not in weekend_dows:
                continue
            template_ids = helpers["date_to_templates"].get(date_iso, [])
            for tid in template_ids:
                key = (staff_id, date_iso, tid)
                if key in vars_map:
                    weekend_vars.append(vars_map[key])
        if not weekend_vars:
            continue
        total_weekends = sum(weekend_vars)
        if priority == "HARD":
            model.Add(total_weekends <= max_weekend)
        else:
            weight = constraint.get("weight", 1)
            penalty = model.NewIntVar(
                0,
                len(weekend_vars),
                f"penalty_{constraint['id']}_{staff_id}_weekend",
            )
            model.Add(total_weekends - max_weekend <= penalty)
            soft_penalties.append(weight * penalty)
            debug.setdefault("soft_constraints", []).append(constraint["id"])


def _add_forbid_staff_on_template(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Forbid specific staff from specific templates.
    If scope.staffIds is omitted, apply to all staff in the schedule.
    """
    priority = (constraint.get("priority") or "HARD").upper()
    scope = constraint.get("scope") or {}
    logger.info(f"FORBID_STAFF_ON_TEMPLATE scope: {scope}")

    raw_staff_ids = scope.get("staffIds")
    if raw_staff_ids:
        staff_ids = [sid for sid in raw_staff_ids if sid in helpers["staff_map"]]
        logger.info(f"FORBID_STAFF_ON_TEMPLATE staff_ids: {staff_ids}")
    else:
        # Default: apply to all staff in scope
        staff_ids = _get_scoped_staff_ids(scope, helpers)
        logger.info(f"FORBID_STAFF_ON_TEMPLATE default staff_ids: {staff_ids}")

    template_ids = scope.get("shiftTemplateIds") or []
    logger.info(f"FORBID_STAFF_ON_TEMPLATE template_ids: {template_ids}")   
    # We still require templates; but staffIds are no longer required
    if not template_ids:
        debug.setdefault("malformed_constraints", []).append(constraint.get("id"))
        return

    dates = _get_scoped_dates(scope, helpers)
    logger.info(f"FORBID_STAFF_ON_TEMPLATE derived staff_ids: {staff_ids}, template_ids: {template_ids}, dates: {dates}")

    logger.info(f"Applying FORBID_STAFF_ON_TEMPLATE for staff: {staff_ids} on templates: {template_ids} on dates: {dates}")

    for staff_id in staff_ids:
        if staff_id not in helpers["staff_map"]:
            continue
        for date_iso in dates:
            for tid in template_ids:
                key = (staff_id, date_iso, tid)
                if key not in vars_map:
                    continue
                v = vars_map[key]
                logger.info(f"  - Constraint FORBID_STAFF_ON_TEMPLATE for {staff_id} on {date_iso} for shift {tid}")
                if priority == "HARD":
                    model.Add(v == 0)
                else:
                    weight = constraint.get("weight", 1)
                    penalty = model.NewIntVar(
                        0,
                        1,
                        f"penalty_{constraint['id']}_{staff_id}_{date_iso}_{tid}",
                    )
                    # v <= penalty -> if v=1, penalty must be at least 1
                    model.Add(v <= penalty)
                    soft_penalties.append(weight * penalty)
                    debug.setdefault("soft_constraints", []).append(constraint["id"])


def _add_limit_staff_to_templates(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Limit staff to only certain templates (whitelist).
    Any assignment outside 'allowed' templates is forbidden/penalized.
    If scope.staffIds is omitted, apply to all staff.
    """
    priority = (constraint.get("priority") or "HARD").upper()
    scope = constraint.get("scope") or {}

    raw_staff_ids = scope.get("staffIds")
    if raw_staff_ids:
        staff_ids = [sid for sid in raw_staff_ids if sid in helpers["staff_map"]]
    else:
        staff_ids = _get_scoped_staff_ids(scope, helpers)

    allowed_template_ids = scope.get("shiftTemplateIds") or []

    if not allowed_template_ids:
        debug.setdefault("malformed_constraints", []).append(constraint.get("id"))
        return

    dates = _get_scoped_dates(scope, helpers)
    allowed_set = set(allowed_template_ids)
    logger.info(f"LIMIT_STAFF_TO_TEMPLATES derived staff_ids: {staff_ids}, allowed_template_ids: {allowed_template_ids}, dates: {dates}")

    for staff_id in staff_ids:
        if staff_id not in helpers["staff_map"]:
            continue
        for date_iso in dates:
            template_ids = helpers["date_to_templates"].get(date_iso, [])
            for tid in template_ids:
                key = (staff_id, date_iso, tid)
                if key not in vars_map:
                    continue
                if tid in allowed_set:
                    continue
                v = vars_map[key]
                if priority == "HARD":
                    model.Add(v == 0)
                else:
                    weight = constraint.get("weight", 1)
                    penalty = model.NewIntVar(
                        0,
                        1,
                        f"penalty_{constraint['id']}_{staff_id}_{date_iso}_{tid}",
                    )
                    model.Add(v <= penalty)
                    soft_penalties.append(weight * penalty)
                    debug.setdefault("soft_constraints", []).append(constraint["id"])



def _add_avoid_staff_pair(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Avoid scheduling specified staff pairs together on the same shift.
    """
    priority = (constraint.get("priority") or "HARD").upper()
    params = constraint.get("params") or {}
    staff_pairs = params.get("staffPairs") or []
    scope = constraint.get("scope") or {}

    if not staff_pairs:
        debug.setdefault("malformed_constraints", []).append(constraint.get("id"))
        return

    scoped_staff_ids = _get_scoped_staff_ids(scope, helpers)
    filtered_pairs = [pair for pair in staff_pairs if len(pair) == 2 and pair[0] in scoped_staff_ids and pair[1] in scoped_staff_ids]

    dates = _get_scoped_dates(scope, helpers)
    logger.info(f"AVOID_STAFF_PAIR derived scoped_staff_ids: {scoped_staff_ids}, filtered_pairs: {filtered_pairs}, dates: {dates}")

    logger.info(f"Scoped staff IDs: {scoped_staff_ids}")
    logger.info(f"Filtered pairs to enforce: {filtered_pairs}")
    logger.info(f"Applying AVOID_STAFF_PAIR for pairs: {filtered_pairs} on dates: {dates}")

    for pair in filtered_pairs:
        if len(pair) != 2:
            continue
        s1, s2 = pair
        for date_iso in dates:
            template_ids = helpers["date_to_templates"].get(date_iso, [])
            for tid in template_ids:
                k1 = (s1, date_iso, tid)
                k2 = (s2, date_iso, tid)
                if k1 not in vars_map or k2 not in vars_map:
                    continue
                v1 = vars_map[k1]
                v2 = vars_map[k2]
                logger.info(f"  - Constraint AVOID_STAFF_PAIR for {s1}, {s2} on {date_iso} for shift {tid}")
                if priority == "HARD":
                    # v1 + v2 <= 1
                    model.Add(v1 + v2 <= 1)
                else:
                    weight = constraint.get("weight", 1)
                    penalty = model.NewIntVar(0, 1, f"penalty_{constraint['id']}_{s1}_{s2}_{date_iso}_{tid}")
                    model.Add(v1 + v2 - 1 <= penalty)
                    soft_penalties.append(weight * penalty)
                    debug.setdefault("soft_constraints", []).append(constraint["id"])


def _add_require_staff_pair(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Encourage/require specified staff pairs to work together when scheduled.
    Implemented as a soft or hard link: v1 == v2 for the same shift.
    """
    priority = (constraint.get("priority") or "SOFT").upper()
    params = constraint.get("params") or {}
    staff_pairs = params.get("staffPairs") or []
    scope = constraint.get("scope") or {}
    dates = _get_scoped_dates(scope, helpers)
    logger.info(f"REQUIRE_STAFF_PAIR derived dates: {dates}")

    if not staff_pairs:
        debug.setdefault("malformed_constraints", []).append(constraint.get("id"))
        return

    for pair in staff_pairs:
        if len(pair) != 2:
            continue
        s1, s2 = pair
        for date_iso in dates:
            template_ids = helpers["date_to_templates"].get(date_iso, [])
            for tid in template_ids:
                k1 = (s1, date_iso, tid)
                k2 = (s2, date_iso, tid)
                if k1 not in vars_map or k2 not in vars_map:
                    continue
                v1 = vars_map[k1]
                v2 = vars_map[k2]
                if priority == "HARD":
                    # v1 == v2
                    model.Add(v1 == v2)
                else:
                    weight = constraint.get("weight", 1)
                    diff = model.NewIntVar(-1, 1, f"diff_{constraint['id']}_{s1}_{s2}_{date_iso}_{tid}")
                    model.Add(diff == v1 - v2)
                    abs_diff = model.NewIntVar(0, 1, f"absdiff_{constraint['id']}_{s1}_{s2}_{date_iso}_{tid}")
                    model.AddAbsEquality(abs_diff, diff)
                    soft_penalties.append(weight * abs_diff)
                    debug.setdefault("soft_constraints", []).append(constraint["id"])


def _add_min_skill_coverage(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Ensure at least minPerShift staff with certain levelId/levelIds per shift.
    """
    priority = (constraint.get("priority") or "HARD").upper()
    params = constraint.get("params") or {}
    min_per_shift = params.get("minPerShift", None)
    if min_per_shift is None:
        return

    scope = constraint.get("scope") or {}
    level_id = scope.get("levelId")
    level_ids = scope.get("levelIds") or []
    target_levels = set([level_id] if level_id else []) | set(level_ids or [])

    if not target_levels:
        debug.setdefault("malformed_constraints", []).append(constraint.get("id"))
        return

    dates = _get_scoped_dates(scope, helpers)
    logger.info(f"MIN_SKILL_COVERAGE derived dates: {dates}")

    for date_iso in dates:
        template_ids = helpers["date_to_templates"].get(date_iso, [])
        for tid in template_ids:
            # collect assignment vars for staff with matching level
            vars_for_shift = []
            for staff_id, s in helpers["staff_map"].items():
                if s.get("levelId") not in target_levels:
                    continue
                key = (staff_id, date_iso, tid)
                if key in vars_map:
                    vars_for_shift.append(vars_map[key])
            if not vars_for_shift:
                continue
            total = sum(vars_for_shift)
            if priority == "HARD":
                model.Add(total >= min_per_shift)
            else:
                weight = constraint.get("weight", 1)
                penalty = model.NewIntVar(0, min_per_shift, f"penalty_{constraint['id']}_{date_iso}_{tid}")
                model.Add(min_per_shift - total <= penalty)
                soft_penalties.append(weight * penalty)
                debug.setdefault("soft_constraints", []).append(constraint["id"])


def _add_max_skill_coverage(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Limit number of staff with certain levelId/levelIds per shift.
    """
    priority = (constraint.get("priority") or "HARD").upper()
    params = constraint.get("params") or {}
    max_per_shift = params.get("maxPerShift", None)
    if max_per_shift is None:
        return

    scope = constraint.get("scope") or {}
    level_id = scope.get("levelId")
    level_ids = scope.get("levelIds") or []
    target_levels = set([level_id] if level_id else []) | set(level_ids or [])

    if not target_levels:
        debug.setdefault("malformed_constraints", []).append(constraint.get("id"))
        return

    dates = _get_scoped_dates(scope, helpers)
    logger.info(f"MAX_SKILL_COVERAGE derived dates: {dates}")

    for date_iso in dates:
        template_ids = helpers["date_to_templates"].get(date_iso, [])
        for tid in template_ids:
            vars_for_shift = []
            for staff_id, s in helpers["staff_map"].items():
                if s.get("levelId") not in target_levels:
                    continue
                key = (staff_id, date_iso, tid)
                if key in vars_map:
                    vars_for_shift.append(vars_map[key])
            if not vars_for_shift:
                continue
            total = sum(vars_for_shift)
            if priority == "HARD":
                model.Add(total <= max_per_shift)
            else:
                weight = constraint.get("weight", 1)
                penalty = model.NewIntVar(0, len(vars_for_shift), f"penalty_{constraint['id']}_{date_iso}_{tid}")
                model.Add(total - max_per_shift <= penalty)
                soft_penalties.append(weight * penalty)
                debug.setdefault("soft_constraints", []).append(constraint["id"])


def _add_prefer_off_days(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Softly prefer that certain staff are not scheduled on certain days.
    Implemented as penalties on assignments for those staff on those days.
    """
    # Always treat as SOFT
    priority = (constraint.get("priority") or "SOFT").upper()
    if priority != "SOFT":
        priority = "SOFT"

    scope = constraint.get("scope") or {}
    staff_ids = scope.get("staffIds") or _get_scoped_staff_ids(scope, helpers)
    dates = _get_scoped_dates(scope, helpers)
    logger.info(f"PREFER_OFF_DAYS derived staff_ids: {staff_ids}, dates: {dates}")

    for staff_id in staff_ids:
        if staff_id not in helpers["staff_map"]:
            continue
        for date_iso in dates:
            template_ids = helpers["date_to_templates"].get(date_iso, [])
            for tid in template_ids:
                key = (staff_id, date_iso, tid)
                if key not in vars_map:
                    continue
                v = vars_map[key]
                weight = constraint.get("weight", 1)
                # penalty equals v (1 if assigned, 0 if not)
                penalty = model.NewIntVar(0, 1, f"penalty_{constraint['id']}_{staff_id}_{date_iso}_{tid}")
                model.Add(penalty == v)
                soft_penalties.append(weight * penalty)
                debug.setdefault("soft_constraints", []).append(constraint["id"])


def _add_prefer_shift_type(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Softly prefer that certain staff work specific templates.
    If scope.staffIds is omitted, apply to all staff.
    """
    priority = (constraint.get("priority") or "SOFT").upper()
    if priority != "SOFT":
        priority = "SOFT"

    scope = constraint.get("scope") or {}

    raw_staff_ids = scope.get("staffIds")
    if raw_staff_ids:
        staff_ids = [sid for sid in raw_staff_ids if sid in helpers["staff_map"]]
    else:
        staff_ids = _get_scoped_staff_ids(scope, helpers)

    preferred_template_ids = scope.get("shiftTemplateIds") or []

    if not preferred_template_ids:
        debug.setdefault("malformed_constraints", []).append(constraint.get("id"))
        return

    dates = _get_scoped_dates(scope, helpers)
    preferred_set = set(preferred_template_ids)
    logger.info(f"PREFER_SHIFT_TYPE derived staff_ids: {staff_ids}, preferred_template_ids: {preferred_template_ids}, dates: {dates}")

    for staff_id in staff_ids:
        if staff_id not in helpers["staff_map"]:
            continue
        for date_iso in dates:
            template_ids = helpers["date_to_templates"].get(date_iso, [])
            for tid in template_ids:
                key = (staff_id, date_iso, tid)
                if key not in vars_map:
                    continue
                v = vars_map[key]
                if tid in preferred_set:
                    # no penalty on preferred shift types
                    continue
                weight = constraint.get("weight", 1)
                penalty = model.NewIntVar(
                    0,
                    1,
                    f"penalty_{constraint['id']}_{staff_id}_{date_iso}_{tid}",
                )
                model.Add(penalty == v)
                soft_penalties.append(weight * penalty)
                debug.setdefault("soft_constraints", []).append(constraint["id"])



def _add_balance_night_shifts(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Softly balance night shifts among staff.
    We approximate by penalizing absolute differences in night-shift counts between staff.
    Uses scope.shiftTemplateIds as 'night' templates.
    """
    params = constraint.get("params") or {}
    scope = constraint.get("scope") or {}

    night_template_ids = scope.get("shiftTemplateIds") or []
    if not night_template_ids:
        # nothing to consider as night
        return

    staff_ids = _get_scoped_staff_ids(scope, helpers)
    dates = _get_scoped_dates(scope, helpers)
    logger.info(f"BALANCE_NIGHT_SHIFTS derived staff_ids: {staff_ids}, dates: {dates}, night_template_ids: {night_template_ids}")

    # Build total night-shift load per staff
    staff_night_load: Dict[str, cp_model.IntVar] = {}
    for staff_id in staff_ids:
        night_vars = []
        for date_iso in dates:
            for tid in night_template_ids:
                key = (staff_id, date_iso, tid)
                if key in vars_map:
                    night_vars.append(vars_map[key])
        if not night_vars:
            continue
        staff_night_load[staff_id] = sum(night_vars)

    staff_ids_with_load = list(staff_night_load.keys())
    weight = constraint.get("weight", params.get("weight", 1))

    # Penalize pairwise differences |load_i - load_j|
    for i in range(len(staff_ids_with_load)):
        for j in range(i + 1, len(staff_ids_with_load)):
            s1 = staff_ids_with_load[i]
            s2 = staff_ids_with_load[j]
            load1 = staff_night_load[s1]
            load2 = staff_night_load[s2]

            diff = model.NewIntVar(
                -1000, 1000, f"night_diff_{constraint['id']}_{s1}_{s2}"
            )
            model.Add(diff == load1 - load2)
            abs_diff = model.NewIntVar(0, 1000, f"night_absdiff_{constraint['id']}_{s1}_{s2}")
            model.AddAbsEquality(abs_diff, diff)
            soft_penalties.append(weight * abs_diff)
            debug.setdefault("soft_constraints", []).append(constraint["id"])


def _add_balance_total_shifts(model, vars_map, constraint, helpers, debug, soft_penalties):
    """
    Softly balance total number of shifts among staff.
    Similar to balance_night_shifts but counts all shifts.
    """
    params = constraint.get("params") or {}
    scope = constraint.get("scope") or {}

    staff_ids = _get_scoped_staff_ids(scope, helpers)
    dates = _get_scoped_dates(scope, helpers)
    logger.info(f"BALANCE_TOTAL_SHIFTS derived staff_ids: {staff_ids}, dates: {dates}")

    staff_total_load: Dict[str, cp_model.IntVar] = {}
    for staff_id in staff_ids:
        shift_vars = []
        for date_iso in dates:
            template_ids = helpers["date_to_templates"].get(date_iso, [])
            for tid in template_ids:
                key = (staff_id, date_iso, tid)
                if key in vars_map:
                    shift_vars.append(vars_map[key])
        if not shift_vars:
            continue
        staff_total_load[staff_id] = sum(shift_vars)

    staff_ids_with_load = list(staff_total_load.keys())
    weight = constraint.get("weight", params.get("weight", 1))

    for i in range(len(staff_ids_with_load)):
        for j in range(i + 1, len(staff_ids_with_load)):
            s1 = staff_ids_with_load[i]
            s2 = staff_ids_with_load[j]
            load1 = staff_total_load[s1]
            load2 = staff_total_load[s2]

            diff = model.NewIntVar(
                -1000, 1000, f"total_diff_{constraint['id']}_{s1}_{s2}"
            )
            model.Add(diff == load1 - load2)
            abs_diff = model.NewIntVar(0, 1000, f"total_absdiff_{constraint['id']}_{s1}_{s2}")
            model.AddAbsEquality(abs_diff, diff)
            soft_penalties.append(weight * abs_diff)
            debug.setdefault("soft_constraints", []).append(constraint["id"])
