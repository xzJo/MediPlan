"use client";

import React, { useState, useEffect } from "react";
import CalendarView from "@/app/[locale]/scheduler/schedules/[id]/draft/components/CalendarView";
import type { Assignment } from "@/types/schedule";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

type WhoAmIResponse = {
  user: { id: string } | null;
  staffId: string | null;
  hospitalId: string | null;
  departmentId: string | null;
  error: string | null;
};

const getCurrentWeekMonday = (): Date => {
  const now = new Date();
  const day = now.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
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
  const year = start.getFullYear();
  return `${startStr} – ${endStr}, ${year}`;
};

const fetchAssignments = async (
  start: Date,
  end: Date
): Promise<Assignment[]> => {
  const startStr = toLocalYMD(start);
  const endStr = toLocalYMD(end);

  const res = await fetch(
    `/api/staff/schedules?start=${startStr}&end=${endStr}`
  );

  if (!res.ok) {
    throw new Error("Failed to fetch assignments");
  }

  const data: { assignments: Assignment[] } = await res.json();
  return data.assignments;
};

export default function StaffSchedulesPageClient() {
  const t = useTranslations("StaffSchedules");

  const [staffId, setStaffId] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [weekStart, setWeekStart] = useState<Date>(getCurrentWeekMonday);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [allStaff, setAllStaff] = useState<{ id: string; name?: string }[]>([]);
  const [allTemplates, setAllTemplates] = useState<
    { id: string; code?: string }[]
  >([]);

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        const start = weekStart;
        const end = new Date(weekStart);
        end.setDate(weekStart.getDate() + 6);

        const startStr = toLocalYMD(start);
        const endStr = toLocalYMD(end);

        const res = await fetch(
          `/api/staff/schedules?start=${startStr}&end=${endStr}`
        );
        const data = await res.json();

        setAssignments(data.assignments);
        setAllStaff(data.staff || []);
        setAllTemplates(data.templates || []);
      } catch (error) {
        console.error("Error loading schedule data:", error);
      } finally {
        setLoading(false);
      }
    };
    void loadData();
  }, [weekStart]);

  useEffect(() => {
    const loadWhoAmI = async () => {
      try {
        const res = await fetch("/api/whoami", { credentials: "include" });
        const data = (await res.json()) as WhoAmIResponse;

        if (!data.user || !data.staffId) {
          // optional: redirect or show error
          setStaffId(null);
        } else {
          setStaffId(data.staffId);
        }
      } catch (e) {
        console.error("whoami failed", e);
        setStaffId(null);
      } finally {
        setAuthLoading(false);
      }
    };

    void loadWhoAmI();
  }, []);

  useEffect(() => {
    const loadAssignments = async () => {
      setLoading(true);
      try {
        const start = weekStart;
        const end = new Date(weekStart);
        end.setDate(weekStart.getDate() + 6);
        const data = await fetchAssignments(start, end);
        setAssignments(data);
      } catch (error) {
        console.error("Error fetching assignments:", error);
        setAssignments([]);
      } finally {
        setLoading(false);
      }
    };
    void loadAssignments();
  }, [weekStart]);

  const goPrevWeek = () => {
    setWeekStart((prev) => {
      const newDate = new Date(prev);
      newDate.setDate(prev.getDate() - 7);
      return newDate;
    });
  };

  const goNextWeek = () => {
    setWeekStart((prev) => {
      const newDate = new Date(prev);
      newDate.setDate(prev.getDate() + 7);
      return newDate;
    });
  };

  const templates: Array<{
    id: string;
    code?: string | null;
    startMinute?: number;
    endMinute?: number;
  }> = []; // Not needed for read-only view

  function downloadCSV(assignments: Assignment[]) {
    if (!assignments.length) return;

    const headers = ["Date", "Staff Name", "Template Code"];

    const rows = assignments.map((a) => [a.date, a.staffName, a.templateCode]);

    const csvContent = [
      headers.join(","),
      ...rows.map((r) => r.join(",")),
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `schedule_${toLocalYMD(weekStart)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function onExport() {
    const startStr = toLocalYMD(weekStart);
    const end = new Date(weekStart);
    end.setDate(weekStart.getDate() + 6);
    const endStr = toLocalYMD(end);

    fetch(`/api/staff/schedules?start=${startStr}&end=${endStr}`)
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch assignments");
        return res.json();
      })
      .then((data: { assignments: Assignment[] }) => {
        downloadCSV(data.assignments);
      })
      .catch((err) => {
        console.error(err);
        alert("Failed to export schedule");
      });
  }

  return (
    <div className="w-full lg:max-w-xxl lg:mx-0 px-3 sm:px-4 md:px-0">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mt-2 mb-4">
        <h1 className="text-xl sm:text-2xl font-bold text-center sm:text-left">
          {t("title")}
        </h1>
      </div>

      {/* Week Navigation Row */}
      <div className="flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-3 sm:gap-4 mb-4">
        <div className="flex items-center gap-2 sm:gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={goPrevWeek}
            className="h-8 w-8 sm:h-9 sm:w-9"
          >
            <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" />
          </Button>

          <div className="text-base sm:text-lg font-medium min-w-[180px] sm:min-w-[220px] text-center">
            {formatWeekRange(weekStart)}
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={goNextWeek}
            className="h-8 w-8 sm:h-9 sm:w-9"
          >
            <ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" />
          </Button>
        </div>
        <Button variant="outline" onClick={() => onExport()}>
          {t("buttons.export")}
        </Button>
      </div>

      {authLoading ? (
        <div className="text-center py-6 text-muted-foreground">
          {t("loading")}
        </div>
      ) : !staffId ? (
        <div className="text-center py-6 text-muted-foreground">
          Unauthorized
        </div>
      ) : loading ? (
        <div className="text-center py-6 text-muted-foreground">
          {t("loading")}
        </div>
      ) : assignments.length === 0 ? (
        <div className="text-center py-6 text-muted-foreground">
          {t("noAssignments")}
        </div>
      ) : (
        <CalendarView
          scheduleId=""
          assignments={assignments}
          templates={allTemplates}
          staff={allStaff}
          locked={true}
          currentStaffId={staffId}
          scheduleStartDate={weekStart}
          scheduleEndDate={
            new Date(new Date(weekStart).setDate(weekStart.getDate() + 6))
          }
          viewMode="SHIFT"
        />
      )}
    </div>
  );
}
