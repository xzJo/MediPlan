// src/app/[locale]/scheduler/schedules/ScheduleListClient.tsx
"use client";

import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { apiGet, apiPost } from "@/lib/scheduleClient";
import { Button } from "@/components/ui/button";
import { useFormatter, useTranslations } from "next-intl";
import type { DateTimeFormatOptions } from "next-intl";
import type { Schedule } from "@/types/schedule";
import { MoreVertical } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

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
  timeZone: "Asia/Kuala_Lumpur",
};

const shortDateOptions: DateTimeFormatOptions = {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  timeZone: "Asia/Kuala_Lumpur",
};

const rangeDayMonthOptions: DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Kuala_Lumpur",
};

const rangeYearOptions: DateTimeFormatOptions = {
  year: "numeric",
  timeZone: "Asia/Kuala_Lumpur",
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
  const t = useTranslations("ScheduleList");
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [selectedRange, setSelectedRange] = useState<string | null>(null);

  // React Query with server-provided initial data
  const schedulesQuery = useQuery<Schedule[], Error>({
    queryKey: ["schedules"],
    queryFn: () => apiGet<Schedule[]>("/api/schedules"),
    initialData: initialSchedules,
    refetchOnWindowFocus: false,
  });

  const schedules = schedulesQuery.data ?? [];
  const now = new Date();

  // Drafts: DRAFT and not finished yet (or missing endDate)
  const drafts = schedules.filter((s) => {
    if (s.status !== "DRAFT") return false;
    if (!s.endDate) return true;
    return new Date(s.endDate) >= now;
  });

  // Posted (upcoming): POSTED and endDate is today or in the future
  const postedUpcoming = schedules.filter((s) => {
    if (s.status !== "POSTED" || !s.endDate) return false;
    return new Date(s.endDate) >= now;
  });

  // Previous: everything else that isn't in drafts or postedUpcoming
  const draftIds = new Set(drafts.map((s) => s.id));
  const postedIds = new Set(postedUpcoming.map((s) => s.id));

  const previous = schedules.filter(
    (s) => !draftIds.has(s.id) && !postedIds.has(s.id)
  );

  async function onDelete(id: string) {
    try {
      setDeletingId(id);
      const res = await fetch(`/api/schedules/${id}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const text = await res.text();
        console.error("Failed to delete schedule", res.status, text);
        alert(t("errors.deleteFailed"));
        return;
      }

      await qc.invalidateQueries({ queryKey: ["schedules"] });
    } catch (error) {
      console.error(error);
      alert(t("errors.deleteFailed"));
    } finally {
      setDeletingId(null);
      setConfirmingId((current) => (current === id ? null : current));
    }
  }

  // a small runtime extractor that is type-safe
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

  function formatDate(d: Date): string {
    return d.toISOString().split("T")[0]; // YYYY-MM-DD
  }

  async function generateUniqueScheduleName(start: Date, end: Date) {
    const displayStart = new Date(start);
    displayStart.setDate(displayStart.getDate() + 1);

    const base = `${formatDate(displayStart)}~${formatDate(end)}`;

    // fetch all schedules to check for collisions
    const existing = await apiGet<{ name?: string }[]>("/api/schedules");
    const names = new Set(existing.map((s) => s.name));

    if (!names.has(base)) {
      return base;
    }

    // find (1), (2), (3)...
    let counter = 1;
    while (names.has(`${base} (${counter})`)) {
      counter++;
    }

    return `${base} (${counter})`;
  }

  function getAvailableRanges(
    schedules: Schedule[],
    numWeeks: number = 4
  ): { start: Date; end: Date }[] {
    const now = new Date();
    const ranges: { start: Date; end: Date }[] = [];
    for (let i = 0; i < numWeeks; i++) {
      const day = now.getDay();
      const daysUntilMonday = day === 1 ? 7 * i : ((8 - day) % 7) + 7 * i;
      const start = new Date(now);
      start.setDate(now.getDate() + daysUntilMonday);
      start.setHours(0, 0, 0, 0);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      end.setHours(23, 59, 59, 999);
      ranges.push({ start, end });
    }
    // Filter out used ranges
    const used = new Set(
      schedules.map(
        (s) =>
          `${formatDate(new Date(s.startDate!))}~${formatDate(
            new Date(s.endDate!)
          )}`
      )
    );
    return ranges.filter(
      (r) => !used.has(`${formatDate(r.start)}~${formatDate(r.end)}`)
    );
  }

  function onCreateSchedule() {
    setCreateDialogOpen(true);
  }

  // Edit or Export
  function onEdit(id: string) {
    router.push(`/scheduler/schedules/${id}/draft`);
  }
  function onExport(id: string, format: "csv" | "xlsx") {
    window.open(`/api/schedules/${id}/export?format=${format}`, "_blank");
  }

  return (
    <div className="w-full lg:max-w-xxl lg:mx-0">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
        <h1 className="text-2xl font-semibold break-words">{t("title")}</h1>
        <Button
          onClick={onCreateSchedule}
          disabled={creating || createDialogOpen}
          aria-busy={creating}
          className="w-full sm:w-auto"
        >
          {creating ? t("buttons.creating") : t("buttons.create")}
        </Button>
      </div>

      {schedulesQuery.isLoading && <div>{t("states.loading")}</div>}
      {schedulesQuery.isError && (
        <div className="text-red-600">{t("states.loadError")}</div>
      )}

      {/* Tabs */}
      <Tabs defaultValue="drafts" className="w-full">
        <TabsList className="inline-flex flex-wrap gap-2">
          <TabsTrigger value="drafts">{t("tabs.drafts")}</TabsTrigger>
          <TabsTrigger value="posted">{t("tabs.posted")}</TabsTrigger>
          <TabsTrigger value="previous">{t("tabs.previous")}</TabsTrigger>
        </TabsList>

        {/* Drafts tab */}
        <TabsContent value="drafts" className="mt-4">
          {drafts.length === 0 ? (
            <div className="text-sm text-muted-foreground">
              {t("empty.drafts")}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {drafts.map((s) => (
                <div
                  key={s.id}
                  className="p-3 border rounded-md flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="font-medium break-words">
                      {s.name ?? t("fallbackName", { id: s.id })}
                      {s.latestUnavailabilityUpdatedAt &&
                        s.latestVersionCreatedAt &&
                        new Date(s.latestUnavailabilityUpdatedAt) >
                          new Date(s.latestVersionCreatedAt) && (
                          <span className="text-amber-900 text-xs ml-2">
                            ⚠️ New unavailability
                          </span>
                        )}
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {t("labels.lastEdited")}{" "}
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
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <span className="px-2 py-1 rounded bg-gray-100 text-xs sm:text-sm">
                      {t(`status.${s.status}`)}
                    </span>
                    <button
                      className="px-2 py-1 border rounded text-xs sm:text-sm"
                      onClick={() => onEdit(s.id)}
                    >
                      {t("buttons.edit")}
                    </button>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="outline"
                          size="icon"
                          className="ml-1"
                          aria-label={t("buttons.moreActions")}
                        >
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          className="text-red-600"
                          onClick={() => setConfirmingId(s.id)}
                        >
                          {t("buttons.delete")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Posted (upcoming) tab */}
        <TabsContent value="posted" className="mt-4">
          {postedUpcoming.length === 0 ? (
            <div className="text-sm text-muted-foreground">
              {t("empty.posted")}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {postedUpcoming.map((s) => (
                <div
                  key={s.id}
                  className="p-3 border rounded-md flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="font-medium break-words">
                      {s.name ?? t("fallbackName", { id: s.id })}
                      {s.latestUnavailabilityUpdatedAt &&
                        s.latestVersionCreatedAt &&
                        new Date(s.latestUnavailabilityUpdatedAt) >
                          new Date(s.latestVersionCreatedAt) && (
                          <span className="text-amber-900 text-xs ml-2">
                            ⚠️ New unavailability
                          </span>
                        )}
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {t("labels.postedOn")}{" "}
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
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <span className="px-2 py-1 rounded bg-gray-100 text-xs sm:text-sm">
                      {t(`status.${s.status}`)}
                    </span>
                    <button
                      className="px-2 py-1 border rounded text-xs sm:text-sm"
                      onClick={() => onEdit(s.id)}
                    >
                      {t("buttons.open")}
                    </button>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="outline"
                          size="icon"
                          className="ml-1"
                          aria-label={t("buttons.moreActions")}
                        >
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => onExport(s.id, "csv")}>
                          {t("buttons.exportCsv")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => onExport(s.id, "xlsx")}
                        >
                          {t("buttons.exportXlsx")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="text-red-600"
                          onClick={() => setConfirmingId(s.id)}
                        >
                          {t("buttons.delete")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Previous tab */}
        <TabsContent value="previous" className="mt-4">
          {previous.length === 0 ? (
            <div className="text-sm text-muted-foreground">
              {t("empty.previous")}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {previous.map((s) => (
                <div
                  key={s.id}
                  className="p-3 border rounded-md flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="font-medium break-words">
                      {s.name ?? t("fallbackName", { id: s.id })}
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {s.status === "POSTED"
                        ? t("labels.postedOn")
                        : t("labels.lastEdited")}{" "}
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
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <span className="px-2 py-1 rounded bg-gray-100 text-xs sm:text-sm">
                      {t(`status.${s.status}`)}
                    </span>
                    <button
                      className="px-2 py-1 border rounded text-xs sm:text-sm"
                      onClick={() => onEdit(s.id)}
                    >
                      {t("buttons.open")}
                    </button>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="outline"
                          size="icon"
                          className="ml-1"
                          aria-label={t("buttons.moreActions")}
                        >
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => onExport(s.id, "csv")}>
                          {t("buttons.exportCsv")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => onExport(s.id, "xlsx")}
                        >
                          {t("buttons.exportXlsx")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="text-red-600"
                          onClick={() => setConfirmingId(s.id)}
                        >
                          {t("buttons.delete")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog
        open={createDialogOpen}
        onOpenChange={(open) => {
          if (!open) {
            setCreateDialogOpen(false);
            setSelectedRange(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("createScheduleDialog.title")}</DialogTitle>
            <DialogDescription>
              {t("createScheduleDialog.description")}
            </DialogDescription>
          </DialogHeader>
          {(() => {
            const availableRanges = getAvailableRanges(schedules);
            return availableRanges.length === 0 ? (
              <div className="text-sm text-muted-foreground">
                {t("createScheduleDialog.noRange")}
              </div>
            ) : (
              <Select
                value={selectedRange ?? ""}
                onValueChange={setSelectedRange}
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={t("createScheduleDialog.selectRange")}
                  />
                </SelectTrigger>
                <SelectContent>
                  {availableRanges.map((range, index) => (
                    <SelectItem key={index} value={index.toString()}>
                      <ClientDateTime
                        date={range.start}
                        options={rangeDayMonthOptions}
                      />
                      {" - "}
                      <ClientDateTime
                        date={range.end}
                        options={rangeDayMonthOptions}
                      />
                      {", "}
                      <ClientDateTime
                        date={range.start}
                        options={rangeYearOptions}
                      />
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            );
          })()}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setCreateDialogOpen(false);
                setSelectedRange(null);
              }}
            >
              {t("createScheduleDialog.cancel")}
            </Button>
            <Button
              onClick={async () => {
                if (!selectedRange) return;

                const index = Number.parseInt(selectedRange, 10);
                if (Number.isNaN(index)) return;

                const availableRanges = getAvailableRanges(schedules);
                const range = availableRanges[index];
                if (!range) return;

                setCreating(true);
                try {
                  const whoami = await apiGet<{
                    hospitalId?: string;
                    departmentId?: string;
                    user?: { id?: string };
                  }>("/api/whoami");

                  if (!whoami?.hospitalId || !whoami?.departmentId) {
                    alert(t("errors.noHospitalOrDepartment"));
                    return;
                  }

                  const name = await generateUniqueScheduleName(
                    range.start,
                    range.end
                  );

                  const payload = {
                    name,
                    hospitalId: whoami.hospitalId,
                    departmentId: whoami.departmentId,
                    startDate: range.start.toISOString(),
                    endDate: range.end.toISOString(),
                    createdBy: whoami.user?.id,
                  };

                  const createdRaw = await apiPost<unknown>(
                    "/api/schedules",
                    payload
                  );

                  const id = extractIdFromCreateResponse(createdRaw);

                  if (!id) {
                    alert(t("errors.noIdOnCreate"));
                    return;
                  }

                  qc.invalidateQueries({ queryKey: ["schedules"] });

                  router.push(`/scheduler/schedules/${id}/draft?autogen=1`);
                } catch (err) {
                  console.error(err);
                  alert(t("errors.createFailed"));
                } finally {
                  setCreating(false);
                  setCreateDialogOpen(false);
                  setSelectedRange(null);
                }
              }}
              disabled={!selectedRange || creating}
            >
              {creating ? t("buttons.creating") : t("buttons.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={confirmingId !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmingId(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dialog.title")}</DialogTitle>
            <DialogDescription>{t("dialog.description")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmingId(null)}>
              {t("dialog.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => confirmingId && onDelete(confirmingId)}
              disabled={!!(confirmingId && deletingId === confirmingId)}
            >
              {confirmingId && deletingId === confirmingId
                ? t("dialog.deleting")
                : t("dialog.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
