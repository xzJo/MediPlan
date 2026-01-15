from typing import Dict, List, Set, Tuple, FrozenSet
from datetime import datetime, date as DateType, datetime as DateTimeType
import logging

logger = logging.getLogger(__name__)

# --------- Scope helper utilities ---------


def _to_iso_date(value) -> str:
    """Normalize any date-like value (date, datetime, str) to 'YYYY-MM-DD' string."""
    if isinstance(value, (DateType, DateTimeType)):
        iso = value.date().isoformat() if isinstance(value, DateTimeType) else value.isoformat()
        logger.info(f"_to_iso_date: converted {value!r} -> {iso}")
        return iso
    # assume string-like
    s = str(value)
    iso = s.split("T")[0]
    logger.info(f"_to_iso_date: treated as string {value!r} -> {iso}")
    return iso


def _compute_dow(date_iso: str) -> str:
    """Return weekday as 'MON'..'SUN' for an ISO date string."""
    try:
        base = date_iso.split("T")[0]
        dt = datetime.fromisoformat(base)
        mapping = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]
        dow = mapping[dt.weekday()]
        logger.info(f"_compute_dow: date={date_iso} -> dow={dow}")
        return dow
    except Exception as exc:
        logger.info(f"_compute_dow: failed to parse {date_iso!r} ({exc}), defaulting to MON")
        return "MON"


def _get_scoped_staff_ids(scope: dict, helpers: dict) -> List[str]:
    """
    Resolve which staff IDs this constraint applies to.
    If scope.staffIds is present, use those (filtered to existing staff).
    Otherwise, apply to all staff in helpers["staff_map"].
    """
    staff_ids = scope.get("staffIds")
    if staff_ids is not None:
        resolved = [s for s in staff_ids if s in helpers["staff_map"]]
        logger.info(
            f"_get_scoped_staff_ids: explicit staffIds={staff_ids}, "
            f"resolved_to_existing={resolved}"
        )
        return resolved

    all_ids = list(helpers["staff_map"].keys())
    logger.info(
        f"_get_scoped_staff_ids: no explicit staffIds, using all staff in schedule={all_ids}"
    )
    return all_ids


def _get_scoped_dates(scope: dict, helpers: dict) -> List[str]:
    """
    Resolve which dates (ISO strings) this constraint applies to,
    based on scope.startDate, scope.endDate, scope.dayOfWeek.
    If none are provided, returns all dates in the schedule.
    """
    all_dates: List[str] = helpers["dates"]

    # 🔧 FIX: Normalize scope dates to ISO format
    start_raw = scope.get("startDate")
    end_raw = scope.get("endDate")
    start = _to_iso_date(start_raw) if start_raw else None
    end = _to_iso_date(end_raw) if end_raw else None
    
    allowed_dow = scope.get("dayOfWeek")

    logger.info(
        f"_get_scoped_dates: incoming scope startDate={start_raw} (normalized={start}), "
        f"endDate={end_raw} (normalized={end}), dayOfWeek={allowed_dow}"
    )

    result: List[str] = []
    for date_iso in all_dates:
        if start and date_iso < start:
            logger.debug(f"  Skipping {date_iso}: before start {start}")
            continue
        if end and date_iso > end:
            logger.debug(f"  Skipping {date_iso}: after end {end}")
            continue

        if allowed_dow:
            dow = helpers["date_to_dow"].get(date_iso)
            if not dow or dow not in allowed_dow:
                logger.debug(f"  Skipping {date_iso}: dow {dow} not in {allowed_dow}")
                continue

        result.append(date_iso)

    logger.info(
        f"_get_scoped_dates: result={result} (count={len(result)}) "
        f"for scope startDate={start}, endDate={end}, dayOfWeek={allowed_dow}"
    )
    return result


def _classify_severity(entries: List[Tuple[str, bool]]) -> str:
    """
    entries: list of (constraint_id, is_hard)
    Returns: "HARD" if any is_hard, "SOFT" if all are soft.
    """
    has_hard = any(is_hard for _, is_hard in entries)
    severity = "HARD" if has_hard else "SOFT"
    logger.info(
        f"_classify_severity: entries={[(cid, is_h) for cid, is_h in entries]} "
        f"-> severity={severity}"
    )
    return severity


# --------- Main conflict detection ---------


def detect_constraint_conflicts(
    constraints: List[dict],
    unavailability_index: Set[Tuple[str, str, str]],
    schedule_range: dict,
    staff_rows: List[dict],
) -> List[dict]:
    """
    Detect conflicts in constraints (HARD and SOFT).

    Args:
        constraints: List of constraint dicts.
        unavailability_index: Set of (staff_id, date_iso_or_full, template_id) where template_id can be None.
        schedule_range: Dict with 'shift_demands' list.
        staff_rows: List of staff dicts for the schedule.

    Returns:
        List of conflict dicts:
        {
          'constraintIds': list[str],
          'type': str,
          'severity': 'HARD' | 'SOFT',
          'message': str,
        }
    """
    logger.info(
        f"detect_constraint_conflicts: start, "
        f"constraints_count={len(constraints)}, "
        f"unavailability_count={len(unavailability_index)}, "
        f"shift_demands_count={len(schedule_range.get('shift_demands', []))}, "
        f"staff_count={len(staff_rows)}"
    )

    # Log raw inputs details
    logger.info(
        f"Raw inputs: constraints_ids={[c.get('id') for c in constraints]}, "
        f"unavailability_index={list(unavailability_index)}, "
        f"shift_demands_dates={[d.get('date') for d in schedule_range.get('shift_demands', [])]}, "
        f"staff_ids={[s.get('id') for s in staff_rows]}"
    )

    shift_demands = schedule_range.get("shift_demands", [])

    # Normalize all schedule dates to ISO strings
    raw_dates = [d["date"] for d in shift_demands if "date" in d]
    dates: List[str] = sorted({_to_iso_date(value) for value in raw_dates})
    date_to_dow = {date_iso: _compute_dow(date_iso) for date_iso in dates}

    template_ids_per_date: Dict[str, Set[str]] = {}
    for d in shift_demands:
        date_iso = _to_iso_date(d["date"])
        template_id = d.get("templateId")
        if template_id:
            template_ids_per_date.setdefault(date_iso, set()).add(template_id)

    logger.info(f"template_ids_per_date: {dict(template_ids_per_date)}")

    # Staff universe = all staff in schedule
    all_staff_ids = {s["id"] for s in staff_rows}
    staff_map = {sid: {} for sid in all_staff_ids}

    normalized_unavailability_index: Set[Tuple[str, str, str]] = {
        (staff_id, _to_iso_date(date_str), template_id if template_id else None)
        for (staff_id, date_str, template_id) in unavailability_index
    }

    helpers = {
        "dates": dates,
        "date_to_dow": date_to_dow,
        "staff_map": staff_map,
    }

    logger.info(
        "detect_constraint_conflicts: helpers initialized | "
        f"dates={dates}, "
        f"staff_ids={list(all_staff_ids)}, "
        f"unavailability_index={list(normalized_unavailability_index)}"
    )

    # Normalize constraints
    hard_avoid: Dict[Tuple[str, str], Dict[str, List[Tuple[str, bool]]]] = {}
    hard_force: Dict[Tuple[str, str], Dict[str, List[Tuple[str, bool]]]] = {}
    min_shifts: Dict[str, Tuple[int, str, bool]] = {}
    max_shifts: Dict[str, Tuple[int, str, bool]] = {}
    avoid_staff_pairs: Dict[FrozenSet[str], List[Tuple[str, bool]]] = {}
    require_staff_pairs: Dict[FrozenSet[str], List[Tuple[str, bool]]] = {}
    min_skill_coverage: Dict[Tuple[str, str], List[Tuple[int, str, bool]]] = {}
    max_skill_coverage: Dict[Tuple[str, str], List[Tuple[int, str, bool]]] = {}

    logger.info("detect_constraint_conflicts: starting normalization loop over constraints")

    for constraint in constraints:
        priority_raw = constraint.get("priority") or "SOFT"
        priority = str(priority_raw).upper()
        is_hard = priority == "HARD"

        constraint_key = constraint.get("constraintKey")
        scope = constraint.get("scope", {}) or {}
        params = constraint.get("params", {}) or {}
        constraint_id = constraint.get("id")

        logger.info(
            f"Normalizing constraint id={constraint_id}, key={constraint_key}, "
            f"priority_raw={priority_raw}, normalized_priority={priority}, "
            f"is_hard={is_hard}"
        )

        # FORBID_STAFF_ON_TEMPLATE
        if constraint_key == "FORBID_STAFF_ON_TEMPLATE":
            staff_ids = _get_scoped_staff_ids(scope, helpers)
            dates_scoped = _get_scoped_dates(scope, helpers)

            # Handle shiftTemplateIds: null/missing = wildcard, empty array = skip
            template_ids = scope.get("shiftTemplateIds")
            if template_ids is None:
                # Get actual template IDs from the schedule for these dates
                # If no dates scoped, use all templates from all dates
                if dates_scoped:
                    actual_templates = set()
                    for date_iso in dates_scoped:
                        actual_templates.update(template_ids_per_date.get(date_iso, set()))
                    template_ids = list(actual_templates) if actual_templates else ["__WILDCARD_ALL__"]
                else:
                    template_ids = ["__WILDCARD_ALL__"]
            elif len(template_ids) == 0:
                # Empty array: constraint has no effect, skip
                logger.info(
                    f"Constraint {constraint_id} (FORBID_STAFF_ON_TEMPLATE) has empty "
                    f"shiftTemplateIds, skipping"
                )
                continue

            logger.info(
                f"Constraint {constraint_id} (FORBID_STAFF_ON_TEMPLATE): "
                f"staff_ids={staff_ids}, dates_scoped={dates_scoped}, "
                f"template_ids={template_ids}"
            )

            for sid in staff_ids:
                for date_iso in dates_scoped:
                    for tid in template_ids:
                        hard_avoid.setdefault((sid, date_iso), {}).setdefault(tid, []).append((constraint_id, is_hard))
                        logger.info(
                            f"  -> hard_avoid[{(sid, date_iso)}][{tid}] append (id={constraint_id}, is_hard={is_hard})"
                        )

        # LIMIT_STAFF_TO_TEMPLATES
        elif constraint_key == "LIMIT_STAFF_TO_TEMPLATES":
            staff_ids = _get_scoped_staff_ids(scope, helpers)
            dates_scoped = _get_scoped_dates(scope, helpers)

            template_ids = scope.get("shiftTemplateIds")

            # 🔧 FIX: Similar handling for wildcards
            if template_ids is None:
                if dates_scoped:
                    actual_templates = set()
                    for date_iso in dates_scoped:
                        actual_templates.update(template_ids_per_date.get(date_iso, set()))
                    template_ids = list(actual_templates) if actual_templates else ["__WILDCARD_ALL__"]
                else:
                    template_ids = ["__WILDCARD_ALL__"]
            elif isinstance(template_ids, list) and len(template_ids) == 0:
                logger.warning(
                    f"Constraint {constraint_id} (LIMIT_STAFF_TO_TEMPLATES) has empty "
                    f"shiftTemplateIds, skipping"
                )
                continue

            logger.info(
                f"Constraint {constraint_id} (LIMIT_STAFF_TO_TEMPLATES): "
                f"staff_ids={staff_ids}, dates_scoped={dates_scoped}, "
                f"template_ids={template_ids}"
            )

            for sid in staff_ids:
                for date_iso in dates_scoped:
                    for tid in template_ids:
                        hard_force.setdefault((sid, date_iso), {}).setdefault(tid, []).append((constraint_id, is_hard))
                        logger.info(
                            f"  -> hard_force[{(sid, date_iso)}][{tid}] append (id={constraint_id}, is_hard={is_hard})"
                        )

        # MIN_SHIFTS_PER_WEEK
        elif constraint_key == "MIN_SHIFTS_PER_WEEK":
            min_val = params.get("minPerWeek")
            logger.info(
                f"Constraint {constraint_id} (MIN_SHIFTS_PER_WEEK): minPerWeek={min_val}"
            )
            if min_val is not None:
                staff_ids = _get_scoped_staff_ids(scope, helpers)
                for sid in staff_ids:
                    if sid in min_shifts:
                        current_val, current_id, current_is_hard = min_shifts[sid]
                        if min_val > current_val:
                            min_shifts[sid] = (min_val, constraint_id, is_hard)
                            logger.info(
                                f"  -> min_shifts[{sid}] updated to "
                                f"(val={min_val}, id={constraint_id}, is_hard={is_hard}) "
                                f"from (val={current_val}, id={current_id}, is_hard={current_is_hard})"
                            )
                    else:
                        min_shifts[sid] = (min_val, constraint_id, is_hard)
                        logger.info(
                            f"  -> min_shifts[{sid}] set to "
                            f"(val={min_val}, id={constraint_id}, is_hard={is_hard})"
                        )

        # MAX_SHIFTS_PER_WEEK
        elif constraint_key == "MAX_SHIFTS_PER_WEEK":
            max_val = params.get("maxPerWeek")
            logger.info(
                f"Constraint {constraint_id} (MAX_SHIFTS_PER_WEEK): maxPerWeek={max_val}"
            )
            if max_val is not None:
                staff_ids = _get_scoped_staff_ids(scope, helpers)
                for sid in staff_ids:
                    if sid in max_shifts:
                        current_val, current_id, current_is_hard = max_shifts[sid]
                        if max_val < current_val:
                            max_shifts[sid] = (max_val, constraint_id, is_hard)
                            logger.info(
                                f"  -> max_shifts[{sid}] updated to "
                                f"(val={max_val}, id={constraint_id}, is_hard={is_hard}) "
                                f"from (val={current_val}, id={current_id}, is_hard={current_is_hard})"
                            )
                    else:
                        max_shifts[sid] = (max_val, constraint_id, is_hard)
                        logger.info(
                            f"  -> max_shifts[{sid}] set to "
                            f"(val={max_val}, id={constraint_id}, is_hard={is_hard})"
                        )

        # AVOID_STAFF_PAIR
        elif constraint_key == "AVOID_STAFF_PAIR":
            staff_pairs = params.get("staffPairs", []) or []
            logger.info(
                f"Constraint {constraint_id} (AVOID_STAFF_PAIR): staff_pairs={staff_pairs}"
            )
            for pair in staff_pairs:
                pair_set = frozenset(pair)
                avoid_staff_pairs.setdefault(pair_set, []).append((constraint_id, is_hard))
                logger.info(
                    f"  -> avoid_staff_pairs[{sorted(list(pair_set))}] "
                    f"append (id={constraint_id}, is_hard={is_hard})"
                )

        # REQUIRE_STAFF_PAIR
        elif constraint_key == "REQUIRE_STAFF_PAIR":
            staff_pairs = params.get("staffPairs", []) or []
            logger.info(
                f"Constraint {constraint_id} (REQUIRE_STAFF_PAIR): staff_pairs={staff_pairs}"
            )
            for pair in staff_pairs:
                pair_set = frozenset(pair)
                require_staff_pairs.setdefault(pair_set, []).append((constraint_id, is_hard))
                logger.info(
                    f"  -> require_staff_pairs[{sorted(list(pair_set))}] "
                    f"append (id={constraint_id}, is_hard={is_hard})"
                )

        # MIN_SKILL_COVERAGE
        elif constraint_key == "MIN_SKILL_COVERAGE":
            min_val = params.get("minPerShift")
            level_names = scope.get("levelNames") or [None]
            shift_template_ids = scope.get("shiftTemplateIds") or [None]
            logger.info(
                f"Constraint {constraint_id} (MIN_SKILL_COVERAGE): "
                f"minPerShift={min_val}, level_names={level_names}, "
                f"shift_template_ids={shift_template_ids}"
            )
            if min_val is not None:
                for level_name in level_names:
                    for tid in shift_template_ids:
                        key = (level_name, tid)
                        min_skill_coverage.setdefault(key, []).append(
                            (min_val, constraint_id, is_hard)
                        )
                        logger.info(
                            f"  -> min_skill_coverage[{key}] append "
                            f"(val={min_val}, id={constraint_id}, is_hard={is_hard})"
                        )

        # MAX_SKILL_COVERAGE
        elif constraint_key == "MAX_SKILL_COVERAGE":
            max_val = params.get("maxPerShift")
            level_names = scope.get("levelNames") or [None]
            shift_template_ids = scope.get("shiftTemplateIds") or [None]
            logger.info(
                f"Constraint {constraint_id} (MAX_SKILL_COVERAGE): "
                f"maxPerShift={max_val}, level_names={level_names}, "
                f"shift_template_ids={shift_template_ids}"
            )
            if max_val is not None:
                for level_name in level_names:
                    for tid in shift_template_ids:
                        key = (level_name, tid)
                        max_skill_coverage.setdefault(key, []).append(
                            (max_val, constraint_id, is_hard)
                        )
                        logger.info(
                            f"  -> max_skill_coverage[{key}] append "
                            f"(val={max_val}, id={constraint_id}, is_hard={is_hard})"
                        )

        else:
            logger.info(
                f"Constraint {constraint_id}: constraintKey={constraint_key} "
                f"not relevant for conflict detection, skipping."
            )

    logger.info(
        "Normalization summary: "
        f"hard_avoid={len(hard_avoid)}, "
        f"hard_force={len(hard_force)}, "
        f"min_shifts={len(min_shifts)}, "
        f"max_shifts={len(max_shifts)}, "
        f"avoid_staff_pairs={len(avoid_staff_pairs)}, "
        f"require_staff_pairs={len(require_staff_pairs)}, "
        f"min_skill_coverage={len(min_skill_coverage)}, "
        f"max_skill_coverage={len(max_skill_coverage)}"
    )

    # Log normalized structures
    logger.info(
        f"Normalized structures: hard_avoid_keys={list(hard_avoid.keys())}, "
        f"normalized_unavailability_index={list(normalized_unavailability_index)}"
    )

    # Detect conflicts
    conflicts: List[dict] = []
    logger.info("detect_constraint_conflicts: starting conflict checks")

    # 1. Avoid vs limit/force on same staff+date+template
    logger.info(f"Starting conflict check: avoid_vs_limit, checking {len(hard_avoid)} staff-date pairs")
    prev_len = len(conflicts)
    for staff_date, avoid_tids in hard_avoid.items():
        if staff_date in hard_force:
            force_tids = hard_force[staff_date]
            conflicting_avoid = []
            conflicting_force = []
            for avoid_tid, avoid_entries in avoid_tids.items():
                for force_tid, force_entries in force_tids.items():
                    if avoid_tid == force_tid or avoid_tid == "__WILDCARD_ALL__" or force_tid == "__WILDCARD_ALL__":
                        conflicting_avoid.extend(avoid_entries)
                        conflicting_force.extend(force_entries)
            if conflicting_avoid and conflicting_force:
                all_entries = conflicting_avoid + conflicting_force
                severity = _classify_severity(all_entries)
                constraint_ids = list(set(cid for cid, _ in all_entries))
                conflict = {
                    "constraintIds": constraint_ids,
                    "type": "avoid_vs_limit_on_template",
                    "severity": severity,
                    "message": f"Staff {staff_date[0]} is both forbidden and limited/forced to work on {staff_date[1]} for conflicting templates",
                }
                conflicts.append(conflict)
                logger.info(
                    f"Conflict detected ({severity}): {conflict['type']} - {conflict['message']} "
                    f"| constraintIds={constraint_ids}"
                )

    logger.info(f"Completed avoid_vs_limit check, added {len(conflicts) - prev_len} conflicts")

    # 2. Force/limit vs unavailability
    logger.info(f"Starting conflict check: force_vs_unavailability, checking {len(hard_force)} entries")
    prev_len = len(conflicts)
    for key, force_entries in hard_force.items():
        if len(key) == 2:
            staff_id, date_iso = key
            template_id = "ALL"
        elif len(key) == 3:
            staff_id, date_iso, template_id = key
        else:
            logger.error("Invalid key in conflict detector: %s", key)
            continue
        
        # 🔧 FIX: Check for unavailability with proper wildcard handling
        # Check both specific template unavailability and whole-day unavailability (None)
        is_unavailable = (
            (staff_id, date_iso, template_id) in normalized_unavailability_index
            or (staff_id, date_iso, None) in normalized_unavailability_index
        )

        logger.debug(
            f"Checking unavailability for {key}: "
            f"specific={(staff_id, date_iso, template_id) in normalized_unavailability_index}, "
            f"whole_day={(staff_id, date_iso, None) in normalized_unavailability_index}, "
            f"is_unavailable={is_unavailable}"
        )

        if is_unavailable:
            # Treat unavailability as a HARD system constraint
            entries = force_entries + [("__UNAVAILABILITY__", True)]
            severity = _classify_severity(entries)

            constraint_ids: List[str] = [cid for cid, _ in force_entries]

            conflict = {
                "constraintIds": constraint_ids,
                "type": "force_vs_unavailability",
                "severity": severity,
                "message": (
                    f"Staff {staff_id} is forced/limited to work on {date_iso} "
                    f"for template {template_id} but is unavailable"
                ),
            }
            conflicts.append(conflict)
            logger.info(
                f"Conflict detected ({severity}): {conflict['type']} - {conflict['message']} "
                f"| constraintIds={constraint_ids}"
            )

    logger.info(f"Completed force_vs_unavailability check, added {len(conflicts) - prev_len} conflicts")

    # 3. Min > Max shifts per week
    logger.info(f"Starting conflict check: min_max_shifts, checking {len(min_shifts)} entries")
    prev_len = len(conflicts)
    for staff_id, (min_val, min_id, min_is_hard) in min_shifts.items():
        if staff_id in max_shifts:
            max_val, max_id, max_is_hard = max_shifts[staff_id]
            logger.info(
                f"Checking min/max shifts for staff={staff_id}: "
                f"min_val={min_val} (id={min_id}, hard={min_is_hard}), "
                f"max_val={max_val} (id={max_id}, hard={max_is_hard})"
            )
            if min_val > max_val:
                entries = [(min_id, min_is_hard), (max_id, max_is_hard)]
                severity = _classify_severity(entries)
                conflict = {
                    "constraintIds": [min_id, max_id],
                    "type": "min_greater_than_max",
                    "severity": severity,
                    "message": (
                        f"Min shifts per week ({min_val}) > max shifts per week "
                        f"({max_val}) for staff {staff_id}"
                    ),
                }
                conflicts.append(conflict)
                logger.info(
                    f"Conflict detected ({severity}): {conflict['type']} - {conflict['message']} "
                    f"| constraintIds={[min_id, max_id]}"
                )

    logger.info(f"Completed min_max_shifts check, added {len(conflicts) - prev_len} conflicts")

    # 4. Avoid vs require staff pairs
    logger.info(f"Starting conflict check: avoid_vs_require_pairs, checking {len(avoid_staff_pairs)} entries")
    prev_len = len(conflicts)
    for pair, avoid_entries in avoid_staff_pairs.items():
        if pair in require_staff_pairs:
            require_entries = require_staff_pairs[pair]
            all_entries = avoid_entries + require_entries
            severity = _classify_severity(all_entries)
            constraint_ids = [cid for (cid, _) in all_entries]
            conflict = {
                "constraintIds": constraint_ids,
                "type": "avoid_vs_require_staff_pair",
                "severity": severity,
                "message": f"Staff pair {sorted(list(pair))} is both avoided and required together",
            }
            conflicts.append(conflict)
            logger.info(
                f"Conflict detected ({severity}): {conflict['type']} - {conflict['message']} "
                f"| constraintIds={constraint_ids}"
            )

    logger.info(f"Completed avoid_vs_require_pairs check, added {len(conflicts) - prev_len} conflicts")

    # 5. Min > Max skill coverage
    logger.info(f"Starting conflict check: min_max_skill_coverage, checking {len(min_skill_coverage)} entries")
    prev_len = len(conflicts)
    for key, min_list in min_skill_coverage.items():
        if key in max_skill_coverage:
            max_list = max_skill_coverage[key]
            max_min_val = max(v for v, _, _ in min_list)
            min_max_val = min(v for v, _, _ in max_list)
            logger.info(
                f"Checking min/max skill coverage for key={key}: "
                f"max_min_val={max_min_val} (from {[(v, cid, is_h) for v, cid, is_h in min_list]}), "
                f"min_max_val={min_max_val} (from {[(v, cid, is_h) for v, cid, is_h in max_list]})"
            )
            if max_min_val > min_max_val:
                # Only the "boundary" constraints actually cause the conflict:
                #  - min rules with value == max_min_val
                #  - max rules with value == min_max_val
                min_offenders = [
                    (v, cid, is_hard)
                    for (v, cid, is_hard) in min_list
                    if v == max_min_val
                ]
                max_offenders = [
                    (v, cid, is_hard)
                    for (v, cid, is_hard) in max_list
                    if v == min_max_val
                ]

                all_entries = [
                    (cid, is_hard)
                    for (_, cid, is_hard) in (min_offenders + max_offenders)
                ]
                severity = _classify_severity(all_entries)

                min_ids = [cid for _, cid, _ in min_offenders]
                max_ids = [cid for _, cid, _ in max_offenders]

                conflict = {
                    "constraintIds": min_ids + max_ids,
                    "type": "min_greater_than_max_skill_coverage",
                    "severity": severity,
                    "message": (
                        f"For level '{key[0]}', template '{key[1]}', "
                        f"min coverage ({max_min_val}) > max coverage ({min_max_val})"
                    ),
                }
                conflicts.append(conflict)
                logger.info(
                    f"Conflict detected ({severity}): {conflict['type']} - {conflict['message']} "
                    f"| constraintIds={min_ids + max_ids}"
                )

    logger.info(f"Completed min_max_skill_coverage check, added {len(conflicts) - prev_len} conflicts")

    logger.info(f"detect_constraint_conflicts: completed, total_conflicts={len(conflicts)}")
    return conflicts