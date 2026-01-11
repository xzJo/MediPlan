"use client";

import React, { useMemo, useState, useRef } from "react";
import type { Assignment as AssignmentType } from "@/types/schedule";
import { useTranslations } from "next-intl";

type CalendarLeave = {
  id: string;
  staffId: string;
  kind: "FULL_DAY" | "PARTIAL";
  startDate: string | Date;
  endDate: string | Date | null;
  status: string;
};

// 1. Define the Shape of a Demand
export type ShiftDemand = {
  templateId: string;
  date: string | Date;
  required: number;
};

type CalendarViewMode = "STAFF" | "SHIFT";

type CalendarViewProps = {
  scheduleId: string;
  assignments: AssignmentType[];
  templates?: Array<{
    id: string;
    code?: string | null;
    startMinute?: number;
    endMinute?: number;
  }>;
  locked?: boolean;
  approvedLeaves?: CalendarLeave[];
  scheduleStartDate?: string | Date | null;
  scheduleEndDate?: string | Date | null;
  viewMode?: CalendarViewMode;
  staff?: Array<{ id: string; name?: string }>;
  // 2. Add the new prop
  shiftDemands?: ShiftDemand[];
  onAssignmentUpdate?: (
    draggedId: string,
    targetDateIso: string,
    targetStaffId: string | null,
    targetTemplateId: string | null
  ) => void;
  onAssignmentCreate?: (
    staffId: string,
    dateIso: string,
    templateId: string
  ) => void;
  currentStaffId?: string;
  onAssignmentDelete?: (assignmentId: string) => void;
  isScheduler?: boolean;
};

// Local helper type to add a normalized ISO date field
type AssignmentWithIso = AssignmentType & { dateIso: string };

export default function CalendarView({
  scheduleId,
  assignments,
  templates = [],
  locked = false,
  approvedLeaves = [],
  scheduleStartDate,
  scheduleEndDate,
  viewMode = "SHIFT",
  staff = [],
  // 3. Destructure the new prop
  shiftDemands = [],
  onAssignmentUpdate,
  onAssignmentCreate,
  currentStaffId,
  onAssignmentDelete,
  isScheduler = false,
}: CalendarViewProps) {
  const t = useTranslations("CalendarView");

  const scheduleRangeRef = useRef<{
    start?: string | Date | null;
    end?: string | Date | null;
  }>({
    start: scheduleStartDate ?? null,
    end: scheduleEndDate ?? null,
  });

  if (scheduleStartDate) {
    scheduleRangeRef.current.start = scheduleStartDate;
  }
  if (scheduleEndDate) {
    scheduleRangeRef.current.end = scheduleEndDate;
  }

  const [draggingId, setDraggingId] = useState<string | null>(null);

  // Normalize Date => "YYYY-MM-DD"
  function isoDay(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dd}`;
  }

  // Normalize assignments so we always have a dateIso key
  const normalizedAssignments = useMemo<AssignmentWithIso[]>(
    () =>
      assignments.map((a) => {
        const raw = a.date as unknown;

        let dateIso: string;
        if (raw instanceof Date) {
          dateIso = isoDay(raw);
        } else if (typeof raw === "string") {
          // Accept "2025-12-01" or "2025-12-01T..." or "2025-12-01 00:00:00"
          dateIso = raw.split("T")[0].split(" ")[0];
        } else {
          dateIso = isoDay(new Date(String(raw)));
        }

        return { ...a, dateIso };
      }),
    [assignments]
  );

  // 4. Create a Map for O(1) lookup of demands: "templateId:YYYY-MM-DD" -> required count
  const demandsMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of shiftDemands) {
      let dateIso: string;
      const raw = d.date;

      if (raw instanceof Date) {
        dateIso = isoDay(raw);
      } else if (typeof raw === "string") {
        dateIso = raw.split("T")[0].split(" ")[0];
      } else {
        dateIso = isoDay(new Date(String(raw)));
      }

      const key = `${d.templateId}:${dateIso}`;
      map.set(key, d.required);
    }
    return map;
  }, [shiftDemands]);

  // Staff rows – just unique staffId + name (for STAFF view)
  const staffRows = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of normalizedAssignments) {
      if (!map.has(a.staffId)) {
        map.set(a.staffId, a.staffName ?? a.staffId);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [normalizedAssignments]);

  // Shift rows – unique templateId + code (for SHIFT view)
  const shiftRows = useMemo(() => {
    const map = new Map<string, { id: string; code: string }>();

    // From templates prop
    for (const tTemplate of templates) {
      map.set(tTemplate.id, {
        id: tTemplate.id,
        code: tTemplate.code ?? tTemplate.id,
      });
    }

    // Ensure templates coming only from assignments are also included
    for (const a of normalizedAssignments) {
      if (!map.has(a.templateId)) {
        map.set(a.templateId, {
          id: a.templateId,
          code: a.templateCode ?? a.templateId,
        });
      }
    }

    return Array.from(map.values());
  }, [templates, normalizedAssignments]);

  function nextMondayRange(periodDays = 14) {
    const now = new Date();
    const day = now.getDay(); // 0..6 (0 = Sunday)
    const daysUntilMonday = day === 1 ? 0 : (8 - day) % 7;
    const start = new Date(now);
    start.setDate(now.getDate() + daysUntilMonday);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(start.getDate() + (periodDays - 1));
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }

  const dateKeys = useMemo<string[]>(() => {
    const hasAssignments = normalizedAssignments.length > 0;

    const parseToDate = (value: string | Date): Date =>
      value instanceof Date ? value : new Date(value);

    const effectiveStart = scheduleRangeRef.current.start ?? null;
    const effectiveEnd = scheduleRangeRef.current.end ?? null;

    if (hasAssignments) {
      const assignmentDates = normalizedAssignments
        .map((a) => a.dateIso)
        .sort();

      const first = assignmentDates[0];
      const firstDate = new Date(first);
      const result: string[] = [];

      for (let i = 0; i < 7; i++) {
        const d = new Date(firstDate);
        d.setDate(firstDate.getDate() + i);
        d.setHours(0, 0, 0, 0);
        result.push(isoDay(d));
      }

      return result;
    }

    if (effectiveStart) {
      const start = parseToDate(effectiveStart);
      start.setHours(0, 0, 0, 0);

      let days = 7;

      if (effectiveEnd) {
        const end = parseToDate(effectiveEnd);
        end.setHours(0, 0, 0, 0);
        const diffMs = end.getTime() - start.getTime();
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1;
        days = Math.min(7, Math.max(1, diffDays));
      }

      const arr: string[] = [];
      for (let i = 0; i < days; i++) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        d.setHours(0, 0, 0, 0);
        arr.push(isoDay(d));
      }
      return arr;
    }

    const { start } = nextMondayRange(7);
    const arr: string[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      d.setHours(0, 0, 0, 0);
      arr.push(isoDay(d));
    }
    return arr;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedAssignments, scheduleStartDate, scheduleEndDate]);

  // Precompute which staff is on leave for which date (staffId:YYYY-MM-DD)
  const leaveByStaffAndDate = useMemo(() => {
    const map = new Map<string, CalendarLeave[]>();

    for (const lr of approvedLeaves) {
      const start = new Date(lr.startDate);
      const end = lr.endDate ? new Date(lr.endDate) : new Date(lr.startDate);

      start.setHours(0, 0, 0, 0);
      end.setHours(0, 0, 0, 0);

      for (
        let d = new Date(start);
        d.getTime() <= end.getTime();
        d.setDate(d.getDate() + 1)
      ) {
        const key = `${lr.staffId}:${isoDay(d)}`;
        const existing = map.get(key) ?? [];
        existing.push(lr);
        map.set(key, existing);
      }
    }

    return map;
  }, [approvedLeaves]);

  function handleDrop(
    targetDateIso: string,
    targetStaffId: string | null,
    targetTemplateId: string | null
  ) {
    if (!draggingId) return;

    // Handle new staff assignment creation
    if (draggingId.startsWith("new-staff-")) {
      const staffId = draggingId.replace("new-staff-", "");
      if (targetTemplateId && onAssignmentCreate) {
        // Prevent duplicate assignment in shift mode
        if (viewMode === "SHIFT") {
          const alreadyAssigned = normalizedAssignments.some(
            (a) =>
              a.staffId === staffId &&
              a.templateId === targetTemplateId &&
              a.dateIso === targetDateIso
          );
          if (alreadyAssigned) {
            setDraggingId(null);
            return;
          }
        }
        onAssignmentCreate(staffId, targetDateIso, targetTemplateId);
      }
      setDraggingId(null);
      return;
    }

    if (!onAssignmentUpdate) return;

    const dragged = normalizedAssignments.find((a) => a.id === draggingId);
    if (!dragged) {
      setDraggingId(null);
      return;
    }

    // In STAFF view, restrict drops to same staff row
    if (viewMode === "STAFF" && dragged.staffId !== targetStaffId) {
      setDraggingId(null);
      return;
    }

    const finalStaffId = targetStaffId ?? dragged.staffId;
    const finalTemplateId = targetTemplateId ?? dragged.templateId;

    // Prevent duplicate assignment in shift mode
    if (viewMode === "SHIFT") {
      const alreadyAssigned = normalizedAssignments.some(
        (a) =>
          a.id !== draggingId &&
          a.staffId === finalStaffId &&
          a.templateId === finalTemplateId &&
          a.dateIso === targetDateIso
      );
      if (alreadyAssigned) {
        setDraggingId(null);
        return;
      }
    }

    onAssignmentUpdate(
      draggingId,
      targetDateIso,
      finalStaffId,
      finalTemplateId
    );
    setDraggingId(null);
  }

  const getLeaveKindLabel = (kind: CalendarLeave["kind"]): string => {
    if (kind === "FULL_DAY") {
      return t("leaveKinds.fullDay");
    }
    return t("leaveKinds.partial");
  };

  return (
    <div className="w-full max-w-full overflow-x-auto overflow-y-auto border rounded">
      <table className="min-w-[640px] md:min-w-full w-full table-auto border-collapse">
        <thead className="bg-gray-50">
          <tr>
            <th className="w-24 sm:w-40 md:w-52 p-2 text-left text-xs sm:text-sm">
              {viewMode === "STAFF" ? t("headers.staff") : t("headers.shift")}
            </th>
            {dateKeys.map((iso) => {
              const d = new Date(iso);
              return (
                <th
                  key={iso}
                  className="p-1.5 sm:p-2 text-center text-[10px] sm:text-xs md:text-sm"
                >
                  {d.toLocaleDateString(undefined, {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                  })}
                </th>
              );
            })}
          </tr>
        </thead>

        <tbody>
          {viewMode === "STAFF"
            ? staffRows.map((row) => (
                <tr key={row.id} className="border-t">
                  <td className="p-2 align-top text-xs sm:text-sm break-words">
                    {row.name}
                  </td>
                  {dateKeys.map((iso) => {
                    const cellAssignments = normalizedAssignments.filter(
                      (a) => a.dateIso === iso && a.staffId === row.id
                    );

                    const cellLeaves =
                      leaveByStaffAndDate.get(`${row.id}:${iso}`) ?? [];

                    return (
                      <td
                        key={`${row.id}-${iso}`}
                        className="p-1 sm:p-1.5 align-top h-20 sm:h-24 md:h-28"
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => void handleDrop(iso, row.id, null)}
                      >
                        <div className="space-y-1">
                          {cellLeaves.map((lr) => (
                            <div
                              key={lr.id}
                              className="p-1 rounded text-[10px] sm:text-[11px] border bg-red-50 text-red-700"
                              title={t("tooltips.approvedLeave", {
                                kind: getLeaveKindLabel(lr.kind),
                              })}
                            >
                              <div className="font-medium leading-tight">
                                {t("labels.onLeave")}
                              </div>
                            </div>
                          ))}

                          {cellAssignments.map((a) => {
                            const isCurrentStaff = a.staffId === currentStaffId;

                            return (
                              <div
                                key={a.id}
                                draggable={!a.locked}
                                onDragStart={() => setDraggingId(a.id)}
                                className={`p-1 rounded text-[10px] sm:text-xs border ${
                                  isCurrentStaff
                                    ? "bg-blue-50 border-blue-200"
                                    : "bg-white"
                                } ${a.locked ? "opacity-60" : ""}`}
                                title={`${a.staffName ?? a.staffId} • ${
                                  a.templateCode ?? a.templateId
                                }`}
                              >
                                <div className="font-medium leading-tight">
                                  {a.templateCode ?? a.templateId}
                                </div>
                                <div className="text-muted-foreground text-[9px] sm:text-[11px] truncate">
                                  {a.staffName}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))
            : shiftRows.map((row) => (
                <tr key={row.id} className="border-t">
                  <td className="p-2 align-top text-xs sm:text-sm break-words">
                    {row.code}
                  </td>
                  {dateKeys.map((iso) => {
                    const cellAssignments = normalizedAssignments.filter(
                      (a) => a.dateIso === iso && a.templateId === row.id
                    );

                    // 5. Calculate demand status for this cell
                    const demandKey = `${row.id}:${iso}`;
                    const demandCount = demandsMap.get(demandKey);
                    const assignedCount = cellAssignments.length;

                    // Logic: Fulfilled if assigned >= required.
                    // If no demand is set, treat as fulfilled (or just hide it).
                    // Here we assume if demandCount is undefined, we hide it.
                    // If demandCount is defined, we show it.
                    const isFulfilled =
                      demandCount !== undefined && assignedCount >= demandCount;

                    return (
                      <td
                        key={`${row.id}-${iso}`}
                        className="p-1 sm:p-1.5 align-top h-20 sm:h-24 md:h-28"
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => void handleDrop(iso, null, row.id)}
                      >
                        <div className="space-y-1">
                          {/* 6. Display Demand Indicator */}
                          {demandCount !== undefined && demandCount > 0 && (
                            <div
                              className={`text-[10px] font-bold mb-1 ${
                                isFulfilled ? "text-black" : "text-red-600"
                              }`}
                            >
                              ({demandCount}){!isFulfilled && t("labels.unmet")}
                            </div>
                          )}

                          {cellAssignments.map((a) => {
                            const isCurrentStaff = a.staffId === currentStaffId;

                            return (
                              <div
                                key={a.id}
                                draggable={!a.locked}
                                onDragStart={() => setDraggingId(a.id)}
                                className={`p-1 rounded text-[10px] sm:text-xs border ${
                                  isCurrentStaff
                                    ? "bg-blue-50 border-blue-200"
                                    : "bg-white"
                                } ${a.locked ? "opacity-60" : ""}`}
                                title={`${a.staffName ?? a.staffId} • ${
                                  a.templateCode ?? row.code
                                }`}
                              >
                                <div className="font-medium leading-tight truncate">
                                  {a.staffName ?? a.staffId}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
        </tbody>
      </table>
      {isScheduler && viewMode === "SHIFT" && staff.length > 0 && (
        <div>
          <div className="flex flex-wrap gap-1 px-2 items-center ">
            <div className="text-xs sm:text-sm align-center pr-2 font-medium">
              {t("staffListTitle")}
            </div>
            {staff.map((s) => (
              <div
                key={s.id}
                draggable
                onDragStart={() => setDraggingId(`new-staff-${s.id}`)}
                className={`p-1 rounded text-[10px] sm:text-xs border font-medium`}
                title={s.name ?? s.id}
              >
                {s.name ?? s.id}
              </div>
            ))}
          </div>
        </div>
      )}
      {isScheduler && (
        <div
          className="mt-2 p-4 border-2 border-dashed border-grey-300 bg-grey-100 text-grey-700 text-center text-sm font-medium"
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            if (draggingId && onAssignmentDelete) {
              onAssignmentDelete(draggingId);
              setDraggingId(null);
            }
          }}
        >
          {t("deleteDragHint")}
        </div>
      )}
    </div>
  );
}
