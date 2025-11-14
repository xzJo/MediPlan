// src/app/[locale]/scheduler/schedules/ScheduleListClient.tsx
"use client";

import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { apiGet, apiPost } from "@/lib/scheduleClient";
import { Button } from "@/components/ui/button";
import { useFormatter } from "next-intl";
import type { DateTimeFormatOptions } from "next-intl";
import type { Schedule } from "@/types/schedule";

/* ---------- Props ---------- */
type ScheduleListClientProps = {
  initialSchedules: Schedule[];
};

/* ---------- Client-only date formatter ---------- */
const fullDateTimeOptions: DateTimeFormatOptions = {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
};

const shortDateOptions: DateTimeFormatOptions = {
  year: "numeric",
  month: "numeric",
  day: "numeric",
};

function ClientDateTime({
  date,
  options,
}: {
  date: string | Date;
  options?: DateTimeFormatOptions;
}) {
  const format = useFormatter();
  return <>{format.dateTime(new Date(date), options)}</>;
}

/* ---------- Main Component ---------- */
export default function ScheduleListClient({
  initialSchedules,
}: ScheduleListClientProps) {
  const router = useRouter();
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);

  // React Query with server-provided initial data
  const schedulesQuery = useQuery<Schedule[], Error>({
    queryKey: ["schedules"],
    queryFn: () => apiGet<Schedule[]>("/api/schedules"),
    initialData: initialSchedules,
    refetchOnWindowFocus: false,
  });

  const schedules = schedulesQuery.data ?? [];
  const drafts = schedules.filter((s) => s.status === "DRAFT");
  const others = schedules.filter((s) => s.status !== "DRAFT");

  // Helpers
  function nextMondayRange(periodDays = 14) {
    const now = new Date();
    const day = now.getDay(); // 0..6
    const daysUntilMonday = day === 1 ? 0 : (8 - day) % 7;
    const start = new Date(now);
    start.setDate(now.getDate() + daysUntilMonday);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(start.getDate() + (periodDays - 1));
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }

  // a small runtime extractor that is type-safe
  // safe extractor — no `any`, operates on `unknown`
  // safe extractor — no `any`, operates on `unknown`
  // safe extractor — no `any`, operates on `unknown`
  // safe extractor — no `any`, no unused types
  function extractIdFromCreateResponse(obj: unknown): string | undefined {
    if (obj === null || typeof obj !== "object") return undefined;
    const o = obj as Record<string, unknown>;

    // { id: "..." }
    if ("id" in o && typeof o["id"] === "string") return o["id"] as string;

    // { data: { id: "..." } }
    if ("data" in o && o.data !== null && typeof o.data === "object") {
      const data = o.data as Record<string, unknown>;
      if ("id" in data && typeof data["id"] === "string")
        return data["id"] as string;
    }

    // { schedule: { id: "..." } }
    if (
      "schedule" in o &&
      o.schedule !== null &&
      typeof o.schedule === "object"
    ) {
      const schedule = o.schedule as Record<string, unknown>;
      if ("id" in schedule && typeof schedule["id"] === "string")
        return schedule["id"] as string;
    }

    return undefined;
  }

  async function onCreateSchedule() {
    setCreating(true);
    try {
      const whoami = await apiGet<{
        hospitalId?: string;
        departmentId?: string;
        user?: { id?: string };
      }>("/api/whoami");

      if (!whoami?.hospitalId || !whoami?.departmentId) {
        alert("Hospital or department not found");
        setCreating(false);
        return;
      }

      const { start, end } = nextMondayRange(14);
      const payload = {
        name: "New schedule (untitled)",
        hospitalId: whoami.hospitalId,
        departmentId: whoami.departmentId,
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        createdBy: whoami.user?.id,
      };

      // keep unknown and narrow it safely
      const createdRaw = (await apiPost<unknown>(
        "/api/schedules",
        payload
      )) as unknown;

      console.log("create schedule response (raw):", createdRaw);

      const id = extractIdFromCreateResponse(createdRaw);

      if (!id) {
        alert(
          "Created schedule did not include an id. Check server response (see console)."
        );
        setCreating(false);
        return;
      }

      qc.invalidateQueries({ queryKey: ["schedules"] });

      router.push(`/scheduler/schedules/${id}/draft`);
    } catch (err) {
      console.error(err);
      alert("Failed to create schedule — check the console for details.");
    } finally {
      setCreating(false);
    }
  }

  // Edit or Export
  function onEdit(id: string) {
    router.push(`/scheduler/schedules/${id}/draft`);
  }
  function onExport(id: string, format: "csv" | "xlsx") {
    window.open(`/api/schedules/${id}/export?format=${format}`, "_blank");
  }

  return (
    <div className="w-full p-4 lg:max-w-xxl lg:mx-0">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-semibold">Schedules</h1>
        <Button
          onClick={onCreateSchedule}
          disabled={creating}
          aria-busy={creating}
        >
          {creating ? "Creating…" : "Create schedule"}
        </Button>
      </div>

      {schedulesQuery.isLoading && <div>Loading schedules…</div>}
      {schedulesQuery.isError && (
        <div className="text-red-600">Failed to load schedules.</div>
      )}

      {/* Drafts */}
      <section className="mb-6">
        <h2 className="text-lg font-medium mb-2">Drafts</h2>
        {drafts.length === 0 ? (
          <div className="text-sm text-muted-foreground">No drafts found.</div>
        ) : (
          <div className="grid gap-3">
            {drafts.map((s) => (
              <div
                key={s.id}
                className="p-3 border rounded flex items-center justify-between"
              >
                <div>
                  <div className="font-medium">
                    {s.name ?? `Schedule ${s.id}`}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Last edited:{" "}
                    {s.updatedAt ? (
                      <ClientDateTime
                        date={s.updatedAt}
                        options={fullDateTimeOptions}
                      />
                    ) : (
                      "—"
                    )}
                    {s.startDate && s.endDate && (
                      <>
                        {" "}
                        •{" "}
                        <ClientDateTime
                          date={s.startDate}
                          options={shortDateOptions}
                        />{" "}
                        -{" "}
                        <ClientDateTime
                          date={s.endDate}
                          options={shortDateOptions}
                        />
                      </>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-1 rounded bg-gray-100 text-sm">
                    {s.status}
                  </span>
                  <button
                    className="px-2 py-1 border rounded"
                    onClick={() => onEdit(s.id)}
                  >
                    Edit
                  </button>
                  <button
                    className="px-2 py-1 border rounded"
                    onClick={() => onExport(s.id, "csv")}
                  >
                    Export CSV
                  </button>
                  <button
                    className="px-2 py-1 border rounded"
                    onClick={() => onExport(s.id, "xlsx")}
                  >
                    Export XLSX
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Previous schedules */}
      <section>
        <h2 className="text-lg font-medium mb-2">Previous schedules</h2>
        {others.length === 0 ? (
          <div className="text-sm text-muted-foreground">
            No previous schedules found.
          </div>
        ) : (
          <div className="grid gap-3">
            {others.map((s) => (
              <div
                key={s.id}
                className="p-3 border rounded flex items-center justify-between"
              >
                <div>
                  <div className="font-medium">
                    {s.name ?? `Schedule ${s.id}`}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {s.status === "POSTED" ? "Posted on " : "Last edited: "}
                    {s.updatedAt ? (
                      <ClientDateTime
                        date={s.updatedAt}
                        options={fullDateTimeOptions}
                      />
                    ) : (
                      "—"
                    )}
                    {s.startDate && s.endDate && (
                      <>
                        {" "}
                        •{" "}
                        <ClientDateTime
                          date={s.startDate}
                          options={shortDateOptions}
                        />{" "}
                        -{" "}
                        <ClientDateTime
                          date={s.endDate}
                          options={shortDateOptions}
                        />
                      </>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-1 rounded bg-gray-100 text-sm">
                    {s.status}
                  </span>
                  <button
                    className="px-2 py-1 border rounded"
                    onClick={() => onEdit(s.id)}
                  >
                    Open
                  </button>
                  <button
                    className="px-2 py-1 border rounded"
                    onClick={() => onExport(s.id, "csv")}
                  >
                    Export CSV
                  </button>
                  <button
                    className="px-2 py-1 border rounded"
                    onClick={() => onExport(s.id, "xlsx")}
                  >
                    Export XLSX
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
