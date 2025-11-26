from typing import Dict, List, Any, Tuple
from datetime import datetime, date, timedelta
import logging

logger = logging.getLogger(__name__)


# --------- Helpers ---------


def _compute_dow(date_iso: str) -> str:
    """Return weekday as 'MON'..'SUN' for an ISO date string."""
    try:
        base = date_iso.split("T")[0]
        dt = datetime.fromisoformat(base)
    except Exception:
        return "MON"
    mapping = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]
    return mapping[dt.weekday()]


def _parse_iso_date(date_iso: str) -> date:
    """Safe helper to convert ISO string to date."""
    base = date_iso.split("T")[0]
    return datetime.fromisoformat(base).date()


def _get_scoped_staff_ids(scope: dict, staff_list: List[dict]) -> List[str]:
    """
    Resolve which staff IDs this constraint applies to.
    If scope.staffIds is present, use those (filtered to existing staff).
    Otherwise, apply to all staff.
    """
    staff_ids = scope.get("staffIds")
    all_staff_ids = {s["id"] for s in staff_list}
    if staff_ids:
        return [s for s in staff_ids if s in all_staff_ids]
    return list(all_staff_ids)


def _get_scoped_dates(scope: dict, all_dates: List[str]) -> List[str]:
    """
    Resolve which dates (ISO strings) this constraint applies to,
    based on scope.startDate, scope.endDate, scope.dayOfWeek.
    If none are provided, returns all dates.
    """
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
            dow = _compute_dow(date_iso)
            if dow not in allowed_dow:
                continue

        result.append(date_iso)

    return result


def _get_scoped_templates(scope: dict, all_template_ids: List[str]) -> List[str]:
    """
    Resolve which template IDs this constraint applies to.
    If scope.shiftTemplateIds is present, use those (filtered to known).
    Otherwise, apply to all templates.
    """
    scope_templates = scope.get("shiftTemplateIds")
    known = set(all_template_ids)
    if scope_templates:
        return [t for t in scope_templates if t in known]
    return list(known)


# --------- Main entrypoint ---------


def evaluate_constraints_on_assignments(
    assignments: List[dict],
    constraints: List[dict],
    staff_list: List[dict],
    shift_demands: List[dict],
) -> Dict[str, dict]:
    """
    Evaluate constraints against existing assignments.

    Args:
        assignments: List of assignment dicts with keys: staffId, date, templateId, etc.
        constraints: List of constraint dicts with jsonPayload containing scope/params
        staff_list: List of staff dicts
        shift_demands: List of shift demand dicts to get all dates

    Returns:
        Dict mapping constraint_id to evaluation result:
        {
            "fulfilled": bool,
            "violation_count": int,
        }
    """
    logger.info(
        "evaluate_constraints_on_assignments: assignments=%d, constraints=%d, staff=%d, shift_demands=%d",
        len(assignments),
        len(constraints),
        len(staff_list),
        len(shift_demands),
    )

    # Build helper structures
    all_dates = sorted(
        set(
            d["date"].isoformat() if hasattr(d["date"], "isoformat") else str(d["date"])
            for d in shift_demands
        )
    )

    # Also include any dates that only appear in assignments
    for a in assignments:
        date_iso = a["date"].isoformat() if hasattr(a["date"], "isoformat") else str(a["date"])
        all_dates.append(date_iso)
    all_dates = sorted(set(all_dates))

    # Group assignments by (staff_id, date, template_id) -> count
    assignment_map: Dict[Tuple[str, str, str], int] = {}
    # Index by (staff, date) and (date, template) for other checks
    by_staff_date: Dict[Tuple[str, str], List[dict]] = {}
    by_date_template: Dict[Tuple[str, str], List[dict]] = {}

    for a in assignments:
        staff_id = a["staffId"]
        date_iso = a["date"].isoformat() if hasattr(a["date"], "isoformat") else str(a["date"])
        template_id = a["templateId"]
        key = (staff_id, date_iso, template_id)
        assignment_map[key] = assignment_map.get(key, 0) + 1

        sd_key = (staff_id, date_iso)
        by_staff_date.setdefault(sd_key, []).append(a)

        dt_key = (date_iso, template_id)
        by_date_template.setdefault(dt_key, []).append(a)

    staff_by_id: Dict[str, dict] = {s["id"]: s for s in staff_list}
    all_template_ids = sorted({a["templateId"] for a in assignments})

    results: Dict[str, dict] = {}

    for constraint in constraints:
        constraint_id = constraint["id"]
        json_payload = constraint.get("jsonPayload") or {}
        constraint_key = json_payload.get("constraintKey") or constraint.get("constraintKey")
        scope = json_payload.get("scope") or {}
        params = json_payload.get("params") or {}

        logger.debug(
            "Evaluating constraint %s: key=%s, scope_keys=%s, params_keys=%s",
            constraint_id,
            constraint_key,
            list(scope.keys()),
            list(params.keys()),
        )

        if not constraint_key:
            logger.warning("Constraint %s missing constraintKey", constraint_id)
            # mark as UNKNOWN later (fulfilled=False, violations=0)
            fulfilled, violations = False, 0
        elif constraint_key == "AVOID_DOUBLE_SHIFTS":
            fulfilled, violations = _evaluate_avoid_double_shifts(
                assignment_map, scope, staff_list, all_dates
            )
        elif constraint_key == "MAX_SHIFTS_PER_DAY":
            fulfilled, violations = _evaluate_max_shifts_per_day(
                assignment_map, scope, params, staff_list, all_dates, all_template_ids
            )
        elif constraint_key == "MAX_CONSECUTIVE_DAYS":
            fulfilled, violations = _evaluate_max_consecutive_days(
                by_staff_date, scope, params, staff_list, all_dates
            )
        elif constraint_key == "MAX_SHIFTS_PER_WEEK":
            fulfilled, violations = _evaluate_max_shifts_per_week(
                assignment_map, scope, params, staff_list, all_dates
            )
        elif constraint_key == "MIN_SHIFTS_PER_WEEK":
            fulfilled, violations = _evaluate_min_shifts_per_week(
                assignment_map, scope, params, staff_list, all_dates
            )
        elif constraint_key == "MAX_CONSECUTIVE_NIGHT_SHIFTS":
            fulfilled, violations = _evaluate_max_consecutive_night_shifts(
                by_staff_date, scope, params, staff_list, all_dates, all_template_ids
            )
        elif constraint_key == "MAX_WEEKEND_SHIFTS":
            fulfilled, violations = _evaluate_max_weekend_shifts(
                by_staff_date, scope, params, staff_list, all_dates
            )
        elif constraint_key == "FORBID_STAFF_ON_TEMPLATE":
            fulfilled, violations = _evaluate_forbid_staff_on_template(
                by_staff_date, scope, staff_list, all_dates
            )
        elif constraint_key == "LIMIT_STAFF_TO_TEMPLATES":
            fulfilled, violations = _evaluate_limit_staff_to_templates(
                by_staff_date, scope, staff_list, all_dates
            )
        elif constraint_key == "AVOID_STAFF_PAIR":
            fulfilled, violations = _evaluate_avoid_staff_pair(
                by_date_template, scope, params, staff_list, all_dates
            )
        elif constraint_key == "REQUIRE_STAFF_PAIR":
            fulfilled, violations = _evaluate_require_staff_pair(
                by_date_template, scope, params, staff_list, all_dates
            )
        elif constraint_key == "MIN_SKILL_COVERAGE":
            fulfilled, violations = _evaluate_min_skill_coverage(
                by_date_template, scope, params, staff_by_id
            )
        elif constraint_key == "MAX_SKILL_COVERAGE":
            fulfilled, violations = _evaluate_max_skill_coverage(
                by_date_template, scope, params, staff_by_id
            )
        elif constraint_key == "PREFER_OFF_DAYS":
            fulfilled, violations = _evaluate_prefer_off_days(
                by_staff_date, scope, staff_list, all_dates
            )
        elif constraint_key == "PREFER_SHIFT_TYPE":
            fulfilled, violations = _evaluate_prefer_shift_type(
                by_staff_date, scope, staff_list, all_dates
            )
        elif constraint_key == "BALANCE_NIGHT_SHIFTS":
            fulfilled, violations = _evaluate_balance_night_shifts(
                by_staff_date, scope, params, staff_list, all_dates, all_template_ids
            )
        elif constraint_key == "BALANCE_TOTAL_SHIFTS":
            fulfilled, violations = _evaluate_balance_total_shifts(
                by_staff_date, scope, params, staff_list, all_dates
            )
        else:
            # Fallback for unknown types
            logger.warning("Unsupported constraint type: %s (id=%s)", constraint_key, constraint_id)
            # mark as UNKNOWN later (fulfilled=False, violations=0)
            fulfilled, violations = False, 0

        logger.info(
            "Constraint %s evaluated -> fulfilled=%s, violation_count=%d",
            constraint_id,
            fulfilled,
            violations,
        )

        results[constraint_id] = {
            "fulfilled": fulfilled,
            "violation_count": violations,
        }

    logger.info(
        "evaluate_constraints_on_assignments completed, results_count=%d",
        len(results),
    )
    return results


# --------- Individual constraint evaluators ---------


def _evaluate_avoid_double_shifts(
    assignment_map: Dict[Tuple[str, str, str], int],
    scope: dict,
    staff_list: List[dict],
    all_dates: List[str],
) -> Tuple[bool, int]:
    """
    AVOID_DOUBLE_SHIFTS:
    No staff should have more than 1 shift per day (across all templates).
    """
    staff_ids = _get_scoped_staff_ids(scope, staff_list)
    dates = _get_scoped_dates(scope, all_dates)

    violation_count = 0

    for staff_id in staff_ids:
        for date_iso in dates:
            shifts_on_date = 0
            for s, d, t in assignment_map.keys():
                if s == staff_id and d == date_iso:
                    shifts_on_date += assignment_map[(s, d, t)]
            if shifts_on_date > 1:
                violation_count += shifts_on_date - 1

    fulfilled = violation_count == 0
    return fulfilled, violation_count


def _evaluate_max_shifts_per_day(
    assignment_map: Dict[Tuple[str, str, str], int],
    scope: dict,
    params: dict,
    staff_list: List[dict],
    all_dates: List[str],
    all_template_ids: List[str],
) -> Tuple[bool, int]:
    """
    MAX_SHIFTS_PER_DAY:
    Staff should not exceed maxPerDay shifts per day (optionally restricted to some templates).
    """
    max_per_day = params.get("maxPerDay")
    if max_per_day is None:
        return True, 0

    staff_ids = _get_scoped_staff_ids(scope, staff_list)
    dates = _get_scoped_dates(scope, all_dates)
    templates = _get_scoped_templates(scope, all_template_ids)

    violation_count = 0

    for staff_id in staff_ids:
        for date_iso in dates:
            shifts_on_date = 0
            for t in templates:
                key = (staff_id, date_iso, t)
                shifts_on_date += assignment_map.get(key, 0)
            if shifts_on_date > max_per_day:
                violation_count += shifts_on_date - max_per_day

    fulfilled = violation_count == 0
    return fulfilled, violation_count


def _evaluate_max_consecutive_days(
    by_staff_date: Dict[Tuple[str, str], List[dict]],
    scope: dict,
    params: dict,
    staff_list: List[dict],
    all_dates: List[str],
) -> Tuple[bool, int]:
    """
    MAX_CONSECUTIVE_DAYS:
    Staff should not exceed maxConsecutiveDays of working days in a row.
    """
    max_consec = params.get("maxConsecutiveDays")
    if max_consec is None:
        return True, 0

    staff_ids = _get_scoped_staff_ids(scope, staff_list)
    dates = _get_scoped_dates(scope, all_dates)

    violation_count = 0
    date_objs = {d: _parse_iso_date(d) for d in dates}

    for staff_id in staff_ids:
        working_dates = [
            d for d in dates if (staff_id, d) in by_staff_date and by_staff_date[(staff_id, d)]
        ]
        if not working_dates:
            continue
        working_dates_sorted = sorted(set(working_dates), key=lambda d: date_objs[d])

        streak = 1
        for i in range(1, len(working_dates_sorted)):
            prev_d = date_objs[working_dates_sorted[i - 1]]
            curr_d = date_objs[working_dates_sorted[i]]
            if curr_d == prev_d + timedelta(days=1):
                streak += 1
            else:
                if streak > max_consec:
                    violation_count += streak - max_consec
                streak = 1
        if streak > max_consec:
            violation_count += streak - max_consec

    fulfilled = violation_count == 0
    return fulfilled, violation_count


def _evaluate_max_shifts_per_week(
    assignment_map: Dict[Tuple[str, str, str], int],
    scope: dict,
    params: dict,
    staff_list: List[dict],
    all_dates: List[str],
) -> Tuple[bool, int]:
    """
    MAX_SHIFTS_PER_WEEK:
    Staff should not exceed maxPerWeek shifts per week.
    """
    max_per_week = params.get("maxPerWeek")
    if max_per_week is None:
        return True, 0

    staff_ids = _get_scoped_staff_ids(scope, staff_list)
    dates = _get_scoped_dates(scope, all_dates)

    weeks_by_date: Dict[str, Tuple[int, int]] = {}
    for date_iso in dates:
        dt = _parse_iso_date(date_iso)
        weeks_by_date[date_iso] = dt.isocalendar()[:2]  # (year, week)

    violation_count = 0

    for staff_id in staff_ids:
        shifts_per_week: Dict[Tuple[int, int], int] = {}
        for date_iso in dates:
            week_key = weeks_by_date.get(date_iso)
            if not week_key:
                continue
            total_on_day = 0
            for s, d, t in assignment_map.keys():
                if s == staff_id and d == date_iso:
                    total_on_day += assignment_map[(s, d, t)]
            if total_on_day > 0:
                shifts_per_week[week_key] = shifts_per_week.get(week_key, 0) + total_on_day

        for week_key, total in shifts_per_week.items():
            if total > max_per_week:
                violation_count += total - max_per_week

    fulfilled = violation_count == 0
    return fulfilled, violation_count


def _evaluate_min_shifts_per_week(
    assignment_map: Dict[Tuple[str, str, str], int],
    scope: dict,
    params: dict,
    staff_list: List[dict],
    all_dates: List[str],
) -> Tuple[bool, int]:
    """
    MIN_SHIFTS_PER_WEEK:
    Staff should work at least minPerWeek shifts per week.
    """
    min_per_week = params.get("minPerWeek")
    if min_per_week is None:
        return True, 0

    staff_ids = _get_scoped_staff_ids(scope, staff_list)
    dates = _get_scoped_dates(scope, all_dates)

    weeks_by_date: Dict[str, Tuple[int, int]] = {}
    for date_iso in dates:
        dt = _parse_iso_date(date_iso)
        weeks_by_date[date_iso] = dt.isocalendar()[:2]

    violation_count = 0

    for staff_id in staff_ids:
        shifts_per_week: Dict[Tuple[int, int], int] = {}
        for date_iso in dates:
            week_key = weeks_by_date.get(date_iso)
            if not week_key:
                continue
            total_on_day = 0
            for s, d, t in assignment_map.keys():
                if s == staff_id and d == date_iso:
                    total_on_day += assignment_map[(s, d, t)]
            if total_on_day > 0:
                shifts_per_week[week_key] = shifts_per_week.get(week_key, 0) + total_on_day

        for week_key, total in shifts_per_week.items():
            if total < min_per_week:
                violation_count += min_per_week - total

    fulfilled = violation_count == 0
    return fulfilled, violation_count


def _evaluate_max_consecutive_night_shifts(
    by_staff_date: Dict[Tuple[str, str], List[dict]],
    scope: dict,
    params: dict,
    staff_list: List[dict],
    all_dates: List[str],
    all_template_ids: List[str],
) -> Tuple[bool, int]:
    """
    MAX_CONSECUTIVE_NIGHT_SHIFTS:
    Staff should not exceed maxConsecutiveNights shifts in a row on night templates.
    Night templates are identified via scope.shiftTemplateIds; if none provided, all templates are considered.
    """
    max_consec = params.get("maxConsecutiveNights")
    if max_consec is None:
        return True, 0

    staff_ids = _get_scoped_staff_ids(scope, staff_list)
    dates = _get_scoped_dates(scope, all_dates)
    night_templates = _get_scoped_templates(scope, all_template_ids)

    violation_count = 0
    date_objs = {d: _parse_iso_date(d) for d in dates}

    for staff_id in staff_ids:
        night_dates: List[str] = []
        for date_iso in dates:
            assignments = by_staff_date.get((staff_id, date_iso)) or []
            if any(a["templateId"] in night_templates for a in assignments):
                night_dates.append(date_iso)
        if not night_dates:
            continue
        night_dates_sorted = sorted(set(night_dates), key=lambda d: date_objs[d])

        streak = 1
        for i in range(1, len(night_dates_sorted)):
            prev_d = date_objs[night_dates_sorted[i - 1]]
            curr_d = date_objs[night_dates_sorted[i]]
            if curr_d == prev_d + timedelta(days=1):
                streak += 1
            else:
                if streak > max_consec:
                    violation_count += streak - max_consec
                streak = 1
        if streak > max_consec:
            violation_count += streak - max_consec

    fulfilled = violation_count == 0
    return fulfilled, violation_count


def _evaluate_max_weekend_shifts(
    by_staff_date: Dict[Tuple[str, str], List[dict]],
    scope: dict,
    params: dict,
    staff_list: List[dict],
    all_dates: List[str],
) -> Tuple[bool, int]:
    """
    MAX_WEEKEND_SHIFTS:
    Limit number of weekend shifts (SAT/SUN) worked by each staff over the scoped period.
    """
    max_weekend = params.get("maxWeekendShifts")
    if max_weekend is None:
        return True, 0

    staff_ids = _get_scoped_staff_ids(scope, staff_list)
    dates = _get_scoped_dates(scope, all_dates)

    violation_count = 0

    for staff_id in staff_ids:
        weekend_shifts = 0
        for date_iso in dates:
            dow = _compute_dow(date_iso)
            if dow not in ("SAT", "SUN"):
                continue
            assignments = by_staff_date.get((staff_id, date_iso)) or []
            if assignments:
                weekend_shifts += 1
        if weekend_shifts > max_weekend:
            violation_count += weekend_shifts - max_weekend

    fulfilled = violation_count == 0
    return fulfilled, violation_count


def _evaluate_forbid_staff_on_template(
    by_staff_date: Dict[Tuple[str, str], List[dict]],
    scope: dict,
    staff_list: List[dict],
    all_dates: List[str],
) -> Tuple[bool, int]:
    """
    FORBID_STAFF_ON_TEMPLATE:
    Specified staff must never work specified templates within scope.
    """
    staff_ids = _get_scoped_staff_ids(scope, staff_list)
    dates = _get_scoped_dates(scope, all_dates)
    forbidden_templates = scope.get("shiftTemplateIds") or []

    if not staff_ids or not forbidden_templates:
        return True, 0

    forbidden_set = set(forbidden_templates)
    violation_count = 0

    for staff_id in staff_ids:
        for date_iso in dates:
            assignments = by_staff_date.get((staff_id, date_iso)) or []
            for a in assignments:
                if a["templateId"] in forbidden_set:
                    violation_count += 1

    fulfilled = violation_count == 0
    return fulfilled, violation_count


def _evaluate_limit_staff_to_templates(
    by_staff_date: Dict[Tuple[str, str], List[dict]],
    scope: dict,
    staff_list: List[dict],
    all_dates: List[str],
) -> Tuple[bool, int]:
    """
    LIMIT_STAFF_TO_TEMPLATES:
    Specified staff may only work the allowed templates.
    """
    staff_ids = _get_scoped_staff_ids(scope, staff_list)
    dates = _get_scoped_dates(scope, all_dates)
    allowed_templates = scope.get("shiftTemplateIds") or []

    if not staff_ids or not allowed_templates:
        return True, 0

    allowed_set = set(allowed_templates)
    violation_count = 0

    for staff_id in staff_ids:
        for date_iso in dates:
            assignments = by_staff_date.get((staff_id, date_iso)) or []
            for a in assignments:
                if a["templateId"] not in allowed_set:
                    violation_count += 1

    fulfilled = violation_count == 0
    return fulfilled, violation_count


def _normalize_staff_pairs_from_scope(scope: dict) -> List[Tuple[str, str]]:
    """
    Build staff pairs purely from scope.staffIds.

    We intentionally ignore params.staffPairs here because they may contain
    human-readable names ("M", "D") instead of canonical UUIDs. All schedule
    assignments use staffId = UUID, and scope.staffIds is already resolved
    to those IDs, so it is the only reliable source for pair evaluation.

    Example:
      scope.staffIds = ["uuid_M", "uuid_D"] ->
        [("uuid_M", "uuid_D")]
    """
    staff_ids = scope.get("staffIds") or []
    staff_ids = [s for s in staff_ids if isinstance(s, str)]

    pairs: List[Tuple[str, str]] = []
    if len(staff_ids) < 2:
        return pairs

    for i in range(len(staff_ids)):
        for j in range(i + 1, len(staff_ids)):
            pairs.append((staff_ids[i], staff_ids[j]))

    return pairs

def _evaluate_avoid_staff_pair(
    by_date_template: Dict[Tuple[str, str], List[dict]],
    scope: dict,
    params: dict,
    staff_list: List[dict],
    all_dates: List[str],
) -> Tuple[bool, int]:
    """
    AVOID_STAFF_PAIR:
    Avoid scheduling specified pairs together on the same shift.

    Implementation detail:
    - We derive pairs *only* from scope.staffIds (UUIDs).
    - We ignore params.staffPairs because it may contain human names which
      don't match assignment staffId values.
    """
    staff_pairs = _normalize_staff_pairs_from_scope(scope)

    if not staff_pairs:
        logger.info(
            "AVOID_STAFF_PAIR: no usable staffIds in scope; treating as trivially satisfied"
        )
        return True, 0

    dates = _get_scoped_dates(scope, all_dates)
    violation_count = 0

    logger.info(
        "AVOID_STAFF_PAIR: evaluating pairs=%s over dates=%s",
        staff_pairs,
        dates,
    )

    for (date_iso, template_id), assignments in by_date_template.items():
        if date_iso not in dates:
            continue
        present_staff = {a["staffId"] for a in assignments}
        for s1, s2 in staff_pairs:
            if s1 in present_staff and s2 in present_staff:
                violation_count += 1
                logger.debug(
                    "AVOID_STAFF_PAIR violation: date=%s template=%s present=%s pair=(%s,%s)",
                    date_iso,
                    template_id,
                    present_staff,
                    s1,
                    s2,
                )

    fulfilled = violation_count == 0
    return fulfilled, violation_count

def _evaluate_require_staff_pair(
    by_date_template: Dict[Tuple[str, str], List[dict]],
    scope: dict,
    params: dict,
    staff_list: List[dict],
    all_dates: List[str],
) -> Tuple[bool, int]:
    """
    REQUIRE_STAFF_PAIR:
    When either member of a pair is scheduled on a shift, require both to be on that shift.
    We count a violation for each shift where exactly one is present.

    Implementation detail:
    - We derive pairs *only* from scope.staffIds (UUIDs).
    - We ignore params.staffPairs because it may contain human names which
      don't match assignment staffId values.
    """
    staff_pairs = _normalize_staff_pairs_from_scope(scope)

    if not staff_pairs:
        logger.info(
            "REQUIRE_STAFF_PAIR: no usable staffIds in scope; treating as trivially satisfied"
        )
        return True, 0

    dates = _get_scoped_dates(scope, all_dates)
    violation_count = 0

    logger.info(
        "REQUIRE_STAFF_PAIR: evaluating pairs=%s over dates=%s",
        staff_pairs,
        dates,
    )

    for (date_iso, template_id), assignments in by_date_template.items():
        if date_iso not in dates:
            continue

        present_staff = {a["staffId"] for a in assignments}

        for s1, s2 in staff_pairs:
            in1 = s1 in present_staff
            in2 = s2 in present_staff
            if in1 ^ in2:  # exactly one present
                violation_count += 1
                logger.debug(
                    "REQUIRE_STAFF_PAIR violation: date=%s template=%s present=%s pair=(%s,%s)",
                    date_iso,
                    template_id,
                    present_staff,
                    s1,
                    s2,
                )

    fulfilled = violation_count == 0
    return fulfilled, violation_count


def _evaluate_min_skill_coverage(
    by_date_template: Dict[Tuple[str, str], List[dict]],
    scope: dict,
    params: dict,
    staff_by_id: Dict[str, dict],
) -> Tuple[bool, int]:
    """
    MIN_SKILL_COVERAGE:
    For each shift, ensure at least minPerShift staff from the required levels/skills.
    We use scope.levelId / scope.levelIds to define which levels count.
    """
    min_per_shift = params.get("minPerShift")
    if min_per_shift is None:
        return True, 0

    level_ids: List[str] = []
    if scope.get("levelId"):
        level_ids.append(scope["levelId"])
    if scope.get("levelIds"):
        level_ids.extend(scope["levelIds"])
    level_ids = list({lid for lid in level_ids if isinstance(lid, str)})

    if not level_ids:
        # No specific levels to enforce → treat as trivially satisfied
        return True, 0

    level_set = set(level_ids)
    violation_count = 0

    for (date_iso, template_id), assignments in by_date_template.items():
        count = 0
        for a in assignments:
            staff = staff_by_id.get(a["staffId"])
            if not staff:
                continue
            staff_level_id = staff.get("levelId")
            if staff_level_id in level_set:
                count += 1
        if count < min_per_shift:
            violation_count += min_per_shift - count

    fulfilled = violation_count == 0
    return fulfilled, violation_count


def _evaluate_max_skill_coverage(
    by_date_template: Dict[Tuple[str, str], List[dict]],
    scope: dict,
    params: dict,
    staff_by_id: Dict[str, dict],
) -> Tuple[bool, int]:
    """
    MAX_SKILL_COVERAGE:
    For each shift, avoid having more than maxPerShift staff from the specified levels.
    If no maxPerShift provided, treat as trivially satisfied.
    """
    max_per_shift = params.get("maxPerShift")
    if max_per_shift is None:
        return True, 0

    level_ids: List[str] = []
    if scope.get("levelId"):
        level_ids.append(scope["levelId"])
    if scope.get("levelIds"):
        level_ids.extend(scope["levelIds"])
    level_ids = list({lid for lid in level_ids if isinstance(lid, str)})

    if not level_ids:
        return True, 0

    level_set = set(level_ids)
    violation_count = 0

    for (date_iso, template_id), assignments in by_date_template.items():
        count = 0
        for a in assignments:
            staff = staff_by_id.get(a["staffId"])
            if not staff:
                continue
            if staff.get("levelId") in level_set:
                count += 1
        if count > max_per_shift:
            violation_count += count - max_per_shift

    fulfilled = violation_count == 0
    return fulfilled, violation_count


def _evaluate_prefer_off_days(
    by_staff_date: Dict[Tuple[str, str], List[dict]],
    scope: dict,
    staff_list: List[dict],
    all_dates: List[str],
) -> Tuple[bool, int]:
    """
    PREFER_OFF_DAYS:
    Soft constraint: staff prefer not to be scheduled on the given days.
    We count one violation per staff-day where they have any assignment on a scoped date.
    """
    staff_ids = _get_scoped_staff_ids(scope, staff_list)
    dates = _get_scoped_dates(scope, all_dates)

    if not staff_ids or not dates:
        return True, 0

    violation_count = 0

    for staff_id in staff_ids:
        for date_iso in dates:
            assignments = by_staff_date.get((staff_id, date_iso)) or []
            if assignments:
                violation_count += 1

    fulfilled = violation_count == 0
    return fulfilled, violation_count


def _evaluate_prefer_shift_type(
    by_staff_date: Dict[Tuple[str, str], List[dict]],
    scope: dict,
    staff_list: List[dict],
    all_dates: List[str],
) -> Tuple[bool, int]:
    """
    PREFER_SHIFT_TYPE:
    Soft constraint: staff prefer to work certain templates.
    We count a violation when scoped staff are assigned to templates outside scope.shiftTemplateIds on scoped dates.
    """
    staff_ids = _get_scoped_staff_ids(scope, staff_list)
    dates = _get_scoped_dates(scope, all_dates)
    preferred_templates = scope.get("shiftTemplateIds") or []

    if not staff_ids or not dates or not preferred_templates:
        return True, 0

    preferred_set = set(preferred_templates)
    violation_count = 0

    for staff_id in staff_ids:
        for date_iso in dates:
            assignments = by_staff_date.get((staff_id, date_iso)) or []
            for a in assignments:
                if a["templateId"] not in preferred_set:
                    violation_count += 1

    fulfilled = violation_count == 0
    return fulfilled, violation_count


def _evaluate_balance_night_shifts(
    by_staff_date: Dict[Tuple[str, str], List[dict]],
    scope: dict,
    params: dict,
    staff_list: List[dict],
    all_dates: List[str],
    all_template_ids: List[str],
) -> Tuple[bool, int]:
    """
    BALANCE_NIGHT_SHIFTS:
    Soft constraint: night shifts should be roughly balanced among staff.
    We compute the difference between max and min night-shift counts among scoped staff.
    If difference > maxDiff (or 1 if not specified), count violation as (diff - maxDiff).
    """
    staff_ids = _get_scoped_staff_ids(scope, staff_list)
    dates = _get_scoped_dates(scope, all_dates)
    night_templates = _get_scoped_templates(scope, all_template_ids)
    if not staff_ids or not dates or not night_templates:
        return True, 0

    night_set = set(night_templates)
    counts: Dict[str, int] = {s: 0 for s in staff_ids}

    for staff_id in staff_ids:
        for date_iso in dates:
            assignments = by_staff_date.get((staff_id, date_iso)) or []
            for a in assignments:
                if a["templateId"] in night_set:
                    counts[staff_id] += 1

    if not counts:
        return True, 0

    vals = list(counts.values())
    max_count = max(vals)
    min_count = min(vals)
    diff = max_count - min_count
    max_diff = params.get("maxDiff", 1)

    if diff > max_diff:
        violation_count = diff - max_diff
    else:
        violation_count = 0

    fulfilled = violation_count == 0
    return fulfilled, violation_count


def _evaluate_balance_total_shifts(
    by_staff_date: Dict[Tuple[str, str], List[dict]],
    scope: dict,
    params: dict,
    staff_list: List[dict],
    all_dates: List[str],
) -> Tuple[bool, int]:
    """
    BALANCE_TOTAL_SHIFTS:
    Soft constraint: total workload (count of shifts) should be roughly balanced among staff.
    We compute the difference between max and min total shift counts.
    If difference > maxDiff (or 1 if not specified), count violation as (diff - maxDiff).
    """
    staff_ids = _get_scoped_staff_ids(scope, staff_list)
    dates = _get_scoped_dates(scope, all_dates)
    if not staff_ids or not dates:
        return True, 0

    counts: Dict[str, int] = {s: 0 for s in staff_ids}

    for staff_id in staff_ids:
        for date_iso in dates:
            assignments = by_staff_date.get((staff_id, date_iso)) or []
            counts[staff_id] += len(assignments)

    vals = list(counts.values())
    if not vals:
        return True, 0

    max_count = max(vals)
    min_count = min(vals)
    diff = max_count - min_count
    max_diff = params.get("maxDiff", 1)

    if diff > max_diff:
        violation_count = diff - max_diff
    else:
        violation_count = 0

    fulfilled = violation_count == 0
    return fulfilled, violation_count
