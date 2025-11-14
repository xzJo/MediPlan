// src/app/[locale]/scheduler/schedules/ScheduleListWrapper.tsx
"use client";

import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ScheduleListClient from "./ScheduleListClient";
import type { Schedule } from "@/types/schedule";

const queryClient = new QueryClient();

export default function ScheduleListWrapper({
  initialSchedules,
}: {
  initialSchedules: Schedule[];
}) {
  return (
    <QueryClientProvider client={queryClient}>
      <ScheduleListClient initialSchedules={initialSchedules} />
    </QueryClientProvider>
  );
}
