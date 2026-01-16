"use client";

import React, { useState, useEffect, useMemo } from "react";
import CalendarView from "@/app/[locale]/scheduler/schedules/[id]/draft/components/CalendarView";
import type { Assignment } from "@/types/schedule";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import SchedulerSkeleton from "./SchedulerSkeleton";

/* ------------------------------------------------------------------ */
/* Types */
/* ------------------------------------------------------------------ */

type WhoAmIResponse = {
  user: { id: string } | null;
  staffId: string | null;
  hospitalId: string | null;
  departmentId: string | null;
  error: string | null;
};

type StaffLite = {
  id: string;
  name?: string;
};

type TemplateLite = {
  id: string;
  code?: string;
};

/* ------------------------------------------------------------------ */
/* Utils */
/* ------------------------------------------------------------------ */

const getCurrentWeekMonday = (): Date => {
  const now = new Date();
  const day = now.getDay(); // 0=Sun, 1=Mon
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diff);
  monday.setHours(0, 0, 0, 0);
  return monday;
};

const toLocalYMD = (d: Date): string => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatWeekRange = (start: Date): string => {
  const end = new Date(start);
  end.setDate(start.getDate() + 6);

  const startStr = start.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
  const endStr = end.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });

  return `${startStr} – ${endStr}, ${start.getFullYear()}`;
};

/* ------------------------------------------------------------------ */
/* Memoized Calendar */
/* ------------------------------------------------------------------ */

const MemoCalendarView = React.memo(CalendarView);

/* ------------------------------------------------------------------ */
/* Component */
/* ------------------------------------------------------------------ */

export default function StaffSchedulesPageClient() {
  const t = useTranslations("StaffSchedules");

  const [staffId, setStaffId] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);

  const [weekStart, setWeekStart] = useState<Date>(getCurrentWeekMonday);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [allStaff, setAllStaff] = useState<StaffLite[]>([]);
  const [allTemplates, setAllTemplates] = useState<TemplateLite[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  /* ------------------------------------------------------------------ */
  /* Derived week range */
  /* ------------------------------------------------------------------ */

  const weekRange = useMemo(() => {
    const end = new Date(weekStart);
    end.setDate(weekStart.getDate() + 6);
    return { start: weekStart, end };
  }, [weekStart]);

  /* ------------------------------------------------------------------ */
  /* Auth: whoami */
  /* ------------------------------------------------------------------ */

  useEffect(() => {
    const loadWhoAmI = async () => {
      try {
        const res = await fetch("/api/whoami", { credentials: "include" });
        if (!res.ok) {
          setStaffId(null);
          return;
        }

        const data = (await res.json()) as WhoAmIResponse;
        setStaffId(data.staffId);
      } catch (err) {
        console.error("whoami failed", err);
        setStaffId(null);
      } finally {
        setAuthLoading(false);
      }
    };

    void loadWhoAmI();
  }, []);

  /* ------------------------------------------------------------------ */
  /* Load weekly schedule */
  /* ------------------------------------------------------------------ */

  useEffect(() => {
    const controller = new AbortController();

    const loadWeekData = async () => {
      setLoading(true);
      try {
        const startStr = toLocalYMD(weekRange.start);
        const endStr = toLocalYMD(weekRange.end);

        const res = await fetch(
          `/api/staff/schedules?start=${startStr}&end=${endStr}`,
          { signal: controller.signal }
        );

        if (!res.ok) {
          throw new Error("Failed to fetch schedules");
        }

        const data: {
          assignments: Assignment[];
          staff?: StaffLite[];
          templates?: TemplateLite[];
        } = await res.json();

        setAssignments(data.assignments);
        setAllStaff(data.staff ?? []);
        setAllTemplates(data.templates ?? []);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          console.error(err);
          setAssignments([]);
        }
      } finally {
        setLoading(false);
      }
    };

    void loadWeekData();
    return () => controller.abort();
  }, [weekRange]);

  /* ------------------------------------------------------------------ */
  /* Navigation */
  /* ------------------------------------------------------------------ */

  const goPrevWeek = () => {
    setWeekStart((prev) => {
      const d = new Date(prev);
      d.setDate(prev.getDate() - 7);
      return d;
    });
  };

  const goNextWeek = () => {
    setWeekStart((prev) => {
      const d = new Date(prev);
      d.setDate(prev.getDate() + 7);
      return d;
    });
  };

  /* ------------------------------------------------------------------ */
  /* Export */
  /* ------------------------------------------------------------------ */

  const downloadCSV = (rows: Assignment[]) => {
    if (!rows.length) return;

    const headers = ["Date", "Staff Name", "Template Code"];
    const body = rows.map((a) => [a.date, a.staffName, a.templateCode]);

    const csv = [headers, ...body].map((r) => r.join(",")).join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = `schedule_${toLocalYMD(weekRange.start)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const onExport = async () => {
    try {
      const startStr = toLocalYMD(weekRange.start);
      const endStr = toLocalYMD(weekRange.end);

      const res = await fetch(
        `/api/staff/schedules?start=${startStr}&end=${endStr}`
      );
      if (!res.ok) {
        throw new Error("Failed to export");
      }

      const data: { assignments: Assignment[] } = await res.json();
      downloadCSV(data.assignments);
    } catch (err) {
      console.error(err);
      alert("Failed to export schedule");
    }
  };

  /* ------------------------------------------------------------------ */
  /* Render */
  /* ------------------------------------------------------------------ */

  return (
    <div className="w-full lg:max-w-xxl lg:mx-0 px-3 sm:px-4 md:px-0">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mt-2 mb-4">
        <h1 className="text-xl sm:text-2xl font-bold text-center sm:text-left">
          {t("title")}
        </h1>
      </div>

      {/* Week navigation */}
      <div className="flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" onClick={goPrevWeek}>
            <ChevronLeft className="h-4 w-4" />
          </Button>

          <div className="text-base sm:text-lg font-medium min-w-[200px] text-center">
            {formatWeekRange(weekStart)}
          </div>

          <Button variant="ghost" size="icon" onClick={goNextWeek}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <Button variant="outline" onClick={onExport}>
          {t("buttons.export")}
        </Button>
      </div>

      {authLoading ? (
        <div className="py-6">
          <SchedulerSkeleton />
        </div>
      ) : !staffId ? (
        <div className="text-center py-6 text-muted-foreground">
          Unauthorized
        </div>
      ) : loading ? (
        <div className="py-6">
          <SchedulerSkeleton />
        </div>
      ) : assignments.length === 0 ? (
        <div className="text-center py-6 text-muted-foreground">
          {t("noAssignments")}
        </div>
      ) : (
        <MemoCalendarView
          scheduleId=""
          assignments={assignments}
          templates={allTemplates}
          staff={allStaff}
          locked
          currentStaffId={staffId}
          scheduleStartDate={weekRange.start}
          scheduleEndDate={weekRange.end}
          viewMode="SHIFT"
        />
      )}
    </div>
  );
}
