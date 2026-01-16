// src/app/[locale]/scheduler/schedules/ScheduleListWrapper.tsx
"use client";

import React, { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ScheduleListClient from "./ScheduleListClient";
import type { Schedule } from "@/types/schedule";
import type { UserContext } from "@/types/schedule";

export default function ScheduleListWrapper({
  initialSchedules,
  userContext,
  role,
}: {
  initialSchedules: Schedule[];
  userContext: UserContext;
  role: string;
}) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 1000 * 60 * 5, // 5 minutes
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ScheduleListClient
        initialSchedules={initialSchedules}
        userContext={userContext}
        role={role}
      />
    </QueryClientProvider>
  );
}
