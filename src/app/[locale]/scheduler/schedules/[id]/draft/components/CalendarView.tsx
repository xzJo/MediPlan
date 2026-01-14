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

type AssignmentWithIso = AssignmentType & { dateIso: string };

const STAFF_COLORS = [
  "#E6194B",
  "#3CB44B",
  "#FFE119",
  "#4363D8",
  "#F58231",
  "#911EB4",
  "#46F0F0",
  "#F032E6",
  "#BCF60C",
  "#FABEBE",
  "#008080",
  "#E6BEFF",
  "#9A6324",
  "#FFFAC8",
  "#800000",
  "#AAFFC3",
  "#808000",
  "#FFD8B1",
  "#000075",
  "#A9A9A9",
  "#F72585",
  "#7209B7",
  "#3A0CA3",
  "#4361EE",
  "#4CC9F0",
  "#FF9F1C",
  "#2EC4B6",
  "#E71D36",
  "#011627",
  "#FF5400",
  "#264653",
  "#2A9D8F",
  "#E9C46A",
  "#F4A261",
  "#E76F51",
  "#606C38",
  "#283618",
  "#DDA15E",
  "#BC6C25",
  "#6A040F",
  "#582F0E",
  "#7F4F24",
  "#936639",
  "#A68A64",
  "#B6AD90",
  "#C2C5AA",
  "#A4AC86",
  "#656D4A",
  "#414833",
  "#333D29",
];

function getStaffStyle(id: string, isHighlight: boolean) {
  if (!isHighlight) {
    return {
      backgroundColor: "#F3F4F6",
      borderColor: "#D1D5DB",
      color: "#9CA3AF",
      borderLeftColor: "#D1D5DB",
    };
  }

  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = id.charCodeAt(i) + ((hash << 5) - hash);
  }

  const index = Math.abs(hash * 137) % STAFF_COLORS.length;
  const baseColor = STAFF_COLORS[index];

  return {
    backgroundColor: `${baseColor}1A`,
    borderColor: `${baseColor}4D`,
    color: baseColor,
    borderLeftColor: baseColor,
  };
}

export default function CalendarView({
  assignments,
  templates = [],
  approvedLeaves = [],
  scheduleStartDate,
  scheduleEndDate,
  viewMode = "SHIFT",
  staff = [],
  shiftDemands = [],
  onAssignmentUpdate,
  onAssignmentCreate,
  currentStaffId,
  onAssignmentDelete,
  isScheduler = false,
}: CalendarViewProps) {
  const t = useTranslations("CalendarView");
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const isoDay = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dd}`;
  };

  const normalizedAssignments = useMemo<AssignmentWithIso[]>(
    () =>
      assignments.map((a) => {
        const raw = a.date as unknown;
        let dateIso: string;
        if (raw instanceof Date) dateIso = isoDay(raw);
        else dateIso = String(raw).split("T")[0].split(" ")[0];
        return { ...a, dateIso };
      }),
    [assignments]
  );

  const demandsMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of shiftDemands) {
      const dateIso =
        d.date instanceof Date
          ? isoDay(d.date)
          : String(d.date).split("T")[0].split(" ")[0];
      map.set(`${d.templateId}:${dateIso}`, d.required);
    }
    return map;
  }, [shiftDemands]);

  const staffRows = useMemo(() => {
    if (staff && staff.length > 0)
      return staff.map((s) => ({ id: s.id, name: s.name ?? s.id }));
    const map = new Map<string, string>();
    for (const a of normalizedAssignments)
      if (!map.has(a.staffId)) map.set(a.staffId, a.staffName ?? a.staffId);
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [staff, normalizedAssignments]);

  const shiftRows = useMemo(() => {
    if (templates && templates.length > 0)
      return templates.map((t) => ({ id: t.id, code: t.code ?? t.id }));
    const map = new Map<string, { id: string; code: string }>();
    for (const a of normalizedAssignments)
      if (!map.has(a.templateId))
        map.set(a.templateId, {
          id: a.templateId,
          code: a.templateCode ?? a.templateId,
        });
    return Array.from(map.values());
  }, [templates, normalizedAssignments]);

  const dateKeys = useMemo<string[]>(() => {
    if (scheduleStartDate && scheduleEndDate) {
      const start = new Date(scheduleStartDate);
      const end = new Date(scheduleEndDate);
      start.setHours(0, 0, 0, 0);
      end.setHours(0, 0, 0, 0);
      const diffDays =
        Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) +
        1;
      return Array.from({ length: Math.min(31, diffDays) }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return isoDay(d);
      });
    }
    return [];
  }, [scheduleStartDate, scheduleEndDate]);

  const leaveByStaffAndDate = useMemo(() => {
    const map = new Map<string, CalendarLeave[]>();
    for (const lr of approvedLeaves) {
      const start = new Date(lr.startDate);
      const end = lr.endDate ? new Date(lr.endDate) : new Date(lr.startDate);
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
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

    let finalStaffId: string | null = targetStaffId;
    let finalTemplateId: string | null = targetTemplateId;

    if (draggingId.startsWith("new-staff-")) {
      finalStaffId = draggingId.replace("new-staff-", "");
    } else {
      const dragged = normalizedAssignments.find((a) => a.id === draggingId);
      if (!dragged) {
        setDraggingId(null);
        return;
      }
      if (!finalStaffId) finalStaffId = dragged.staffId;
      if (!finalTemplateId) finalTemplateId = dragged.templateId;
    }

    if (finalStaffId) {
      const isAlreadyWorkingThatDay = normalizedAssignments.some(
        (a) =>
          a.staffId === finalStaffId &&
          a.dateIso === targetDateIso &&
          a.id !== draggingId
      );

      if (isAlreadyWorkingThatDay) {
        alert(
          t("errors.maxOneShiftPerDay") ||
            "Staff member is already assigned to a shift on this day."
        );
        setDraggingId(null);
        return;
      }
    }

    if (draggingId.startsWith("new-staff-")) {
      if (finalStaffId && finalTemplateId && onAssignmentCreate) {
        onAssignmentCreate(finalStaffId, targetDateIso, finalTemplateId);
      }
    } else if (onAssignmentUpdate && finalStaffId && finalTemplateId) {
      onAssignmentUpdate(
        draggingId,
        targetDateIso,
        finalStaffId,
        finalTemplateId
      );
    }

    setDraggingId(null);
  }

  const getLeaveKindLabel = (kind: CalendarLeave["kind"]): string =>
    kind === "FULL_DAY" ? t("leaveKinds.fullDay") : t("leaveKinds.partial");
  console.log("--- Staff List Debug ---", {
    isScheduler,
    viewMode,
    staffCount: staff.length,
    staffData: staff,
  });

  return (
    <div className="w-full max-w-full overflow-x-auto border rounded">
      <table className="min-w-[640px] md:min-w-full w-full table-auto border-collapse">
        <thead className="bg-gray-50">
          <tr>
            <th className="w-24 sm:w-40 md:w-52 p-2 text-left text-xs sm:text-sm">
              {viewMode === "STAFF" ? t("headers.staff") : t("headers.shift")}
            </th>
            {dateKeys.map((iso) => (
              <th
                key={iso}
                className="p-1.5 text-center text-[10px] sm:text-xs"
              >
                {new Date(iso).toLocaleDateString(undefined, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {viewMode === "STAFF"
            ? staffRows.map((row) => (
                <tr key={row.id} className="border-t">
                  <td className="p-2 align-top text-xs sm:text-sm font-bold border-r">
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
                        className="p-1 h-24 align-top border-l"
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => void handleDrop(iso, row.id, null)}
                      >
                        <div className="space-y-1">
                          {cellLeaves.map((lr) => (
                            <div
                              key={lr.id}
                              className="p-1 rounded text-[10px] border bg-red-50 text-red-700"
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
                            const isHighlight =
                              !currentStaffId || a.staffId === currentStaffId;
                            const style = getStaffStyle(
                              a.templateId,
                              isHighlight
                            );
                            return (
                              <div
                                key={a.id}
                                draggable={!a.locked}
                                onDragStart={() => setDraggingId(a.id)}
                                style={style}
                                className={`p-1.5 text-[10px] font-bold border rounded border-l-4 truncate shadow-sm transition-all ${
                                  !isHighlight ? "grayscale" : "hover:scale-105"
                                }`}
                              >
                                {a.templateCode ?? "Shift"}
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
                  <td className="p-2 align-top text-xs sm:text-sm font-bold border-r">
                    {row.code}
                  </td>
                  {dateKeys.map((iso) => {
                    const cellAssignments = normalizedAssignments.filter(
                      (a) => a.dateIso === iso && a.templateId === row.id
                    );
                    const demandKey = `${row.id}:${iso}`;
                    const demandCount = demandsMap.get(demandKey);
                    const isFulfilled =
                      demandCount !== undefined &&
                      cellAssignments.length >= demandCount;
                    return (
                      <td
                        key={`${row.id}-${iso}`}
                        className="p-1 h-24 align-top border-l"
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => void handleDrop(iso, null, row.id)}
                      >
                        <div className="space-y-1">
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
                            const isHighlight =
                              !currentStaffId || a.staffId === currentStaffId;
                            const style = getStaffStyle(a.staffId, isHighlight);
                            return (
                              <div
                                key={a.id}
                                draggable={!a.locked}
                                onDragStart={() => setDraggingId(a.id)}
                                style={style}
                                className={`p-1.5 text-[10px] font-bold border rounded border-l-4 truncate shadow-sm transition-all ${
                                  !isHighlight ? "grayscale" : "hover:scale-105"
                                }`}
                              >
                                {a.staffName ?? "Staff"}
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
        <div className="p-4 border-t bg-gray-50">
          <div className="text-sm font-bold mb-3 text-gray-700">
            {t("staffListTitle")}
          </div>
          <div className="flex flex-wrap gap-2">
            {staff.map((s) => {
              const isMe = s.id === currentStaffId;
              const sStyle = getStaffStyle(s.id, isMe || !currentStaffId);
              return (
                <div
                  key={s.id}
                  draggable
                  onDragStart={() => setDraggingId(`new-staff-${s.id}`)}
                  style={sStyle}
                  className="p-1.5 text-[10px] font-bold border rounded border-l-4 truncate shadow-sm transition-all shadow-sm cursor-grab active:cursor-grabbing"
                >
                  {s.name ?? s.id}
                </div>
              );
            })}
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
