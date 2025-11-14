// src/app/[locale]/scheduler/schedules/page.tsx
import React from "react";
import { prisma } from "@/server/prisma";
import ScheduleListWrapper from "./ScheduleListWrapper";
import type { Schedule } from "@/types/schedule";

// Serialize Prisma Date -> ISO strings
async function loadSchedules(): Promise<Schedule[]> {
  const rows = await prisma.schedule.findMany({
    orderBy: { updatedAt: "desc" },
    take: 200,
  });

  return rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    startDate: r.startDate?.toISOString() ?? "",
    endDate: r.endDate?.toISOString() ?? "",
  }));
}

export default async function Page() {
  const initialSchedules = await loadSchedules();

  return (
    // Pass **only serialized props** to the client component
    <ScheduleListWrapper initialSchedules={initialSchedules} />
  );
}
