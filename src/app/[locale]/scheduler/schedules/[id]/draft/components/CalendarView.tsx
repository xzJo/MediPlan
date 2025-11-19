// apps/mediplan/app/schedules/[id]/draft/components/CalendarView.tsx
"use client";
import React, { useMemo, useState } from "react";
import { apiPatch } from "@/lib/scheduleClient";
import type { Assignment as AssignmentType } from "@/types/schedule";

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
};

/**
 * Minimal calendar grid (staff rows x dates columns).
 * Drag an assignment and drop onto another date cell to move it.
 */
export default function CalendarView({
  scheduleId,
  assignments,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  templates = [],
  locked = false,
}: CalendarViewProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const staffRows = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of assignments) {
      if (!map.has(a.staffId)) map.set(a.staffId, a.staffName ?? a.staffId);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [assignments]);

  function nextMondayRange(periodDays = 14) {
    const now = new Date();
    const day = now.getDay(); // 0..6 (0 = Sunday)
    // days until next Monday: if today is Monday (1) then 0, else compute
    const daysUntilMonday = day === 1 ? 0 : (8 - day) % 7;
    const start = new Date(now);
    start.setDate(now.getDate() + daysUntilMonday);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(start.getDate() + (periodDays - 1));
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }

  const dates = useMemo(() => {
    // If no assignments exist, show next Monday + 6 more days (1 week starting next Monday)
    if (!assignments.length) {
      const { start } = nextMondayRange(7);
      const arr = Array.from({ length: 7 }).map((_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        d.setHours(0, 0, 0, 0);
        return d;
      });
      return arr;
    }

    // Otherwise compute 7-day window starting from min assignment date (existing behavior)
    const ds = assignments.map((a) => new Date(a.date));
    const min = new Date(Math.min(...ds.map((d) => d.getTime())));
    min.setHours(0, 0, 0, 0);
    const arr: Date[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(min);
      d.setDate(min.getDate() + i);
      d.setHours(0, 0, 0, 0);
      arr.push(d);
    }
    return arr;
  }, [assignments]);

  function isoDay(d: Date) {
    // normalize to YYYY-MM-DDT00:00:00.000Z-like string using local date components
    // keep it stable for keys
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dd}`; // simple YYYY-MM-DD key (no timezone suffix)
  }

  async function handleDrop(targetDateIso: string, targetStaffId: string) {
    if (!draggingId) return;
    if (locked) {
      alert("Schedule locked — cannot edit now.");
      setDraggingId(null);
      return;
    }
    try {
      // find the dragged assignment to extract templateId
      const dragged = assignments.find((a) => a.id === draggingId);
      if (!dragged) throw new Error("Dragged assignment not found");
      await apiPatch(`/api/schedules/${scheduleId}/assignments/${draggingId}`, {
        date: targetDateIso,
        staffId: targetStaffId,
        templateId: dragged.templateId,
      });
      // emit event to let hooks refresh (useSchedule will pick up job / polling)
      window.dispatchEvent(new CustomEvent("mediplan.assignment.updated"));
    } catch (err: unknown) {
      console.error("Failed to move assignment", err);
      alert("Failed to move assignment");
    } finally {
      setDraggingId(null);
    }
  }

  return (
    <div className="overflow-auto border rounded">
      <table className="w-full table-fixed">
        <thead className="bg-gray-50">
          <tr>
            <th className="w-48 p-2 text-left">Staff</th>
            {dates.map((d) => (
              <th key={isoDay(d)} className="p-2 text-center text-sm">
                {d.toLocaleDateString(undefined, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                })}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {staffRows.map((row) => (
            <tr key={row.id} className="border-t">
              <td className="p-2 align-top">{row.name}</td>
              {dates.map((d) => {
                const iso = isoDay(d);
                const cellAssignments = assignments.filter(
                  (a) =>
                    new Date(a.date).toDateString() ===
                      new Date(iso).toDateString() && a.staffId === row.id
                );
                return (
                  <td
                    key={`${row.id}-${iso}`}
                    className="p-1 align-top h-28"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDrop(iso, row.id)}
                  >
                    <div className="space-y-1">
                      {cellAssignments.map((a) => (
                        <div
                          key={a.id}
                          draggable={!a.locked && !locked}
                          onDragStart={() => setDraggingId(a.id)}
                          className={`p-1 rounded text-xs border bg-white ${
                            a.locked ? "opacity-60" : ""
                          }`}
                          title={`${a.staffName ?? a.staffId} • ${
                            a.templateCode ?? a.templateId
                          }`}
                        >
                          <div className="font-medium">
                            {a.templateCode ?? a.templateId}
                          </div>
                          <div className="text-muted-foreground text-[11px]">
                            {a.staffName}
                          </div>
                        </div>
                      ))}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
