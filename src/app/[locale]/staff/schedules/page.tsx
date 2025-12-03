"use client";

import React, { useState, useEffect } from "react";
import CalendarView from "@/app/[locale]/scheduler/schedules/[id]/draft/components/CalendarView";
import type { Assignment } from "@/types/schedule";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";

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
  const startStr = start.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  const endStr = end.toLocaleDateString("en-US", {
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

export default function StaffSchedulesPage() {
  const [weekStart, setWeekStart] = useState<Date>(getCurrentWeekMonday);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);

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
    loadAssignments();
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

  return (
    <div className="w-full lg:max-w-xxl lg:mx-0">
      <h1 className="text-2xl font-bold">Schedules</h1>

      {/* Week Navigation Row */}
      <div className="flex items-center justify-center gap-4 mb-4">
        <Button variant="ghost" size="icon" onClick={goPrevWeek}>
          <ChevronLeft className="h-5 w-5" />
        </Button>

        <div className="text-lg font-medium min-w-[200px] text-center">
          {formatWeekRange(weekStart)}
        </div>

        <Button variant="ghost" size="icon" onClick={goNextWeek}>
          <ChevronRight className="h-5 w-5" />
        </Button>
      </div>

      {loading ? (
        <div className="text-center py-8 text-muted-foreground">Loading...</div>
      ) : assignments.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          No assignments for this week
        </div>
      ) : (
        <CalendarView
          scheduleId=""
          assignments={assignments}
          templates={templates}
          locked={true}
        />
      )}
    </div>
  );
}
