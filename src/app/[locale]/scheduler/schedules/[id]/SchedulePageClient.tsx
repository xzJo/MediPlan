// src/app/[locale]/scheduler/schedules/[id]/SchedulePageClient.tsx
"use client";

import { useSchedule } from "@/hooks/useSchedule";
import type { Schedule } from "@/types/schedule";

interface SchedulePageClientProps {
  scheduleId: string;
}

export default function SchedulePageClient({
  scheduleId,
}: SchedulePageClientProps) {
  const { scheduleQuery } = useSchedule(scheduleId);

  if (scheduleQuery.isLoading) return <div>Loading...</div>;
  if (scheduleQuery.isError) return <div>Error loading schedule</div>;

  const schedule: Schedule | undefined = scheduleQuery.data;

  return (
    <div>
      <h1>Schedule Overview</h1>
      <p>{schedule?.name}</p>
    </div>
  );
}
