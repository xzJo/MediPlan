"use client";

import { useSchedule } from "@/hooks/useSchedule";
import type { Schedule } from "@/types/schedule";

interface SchedulePageProps {
  params: { id: string | string[] };
}

export default function SchedulePage({ params }: SchedulePageProps) {
  const scheduleId = Array.isArray(params.id) ? params.id[0] : params.id;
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
