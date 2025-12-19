// src/app/[locale]/scheduler/schedules/page.tsx
import React from "react";
import { prisma } from "@/server/prisma";
import ScheduleListWrapper from "./ScheduleListWrapper";
import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth/getServerUser";
import { getUserScope } from "@/lib/auth/getUserScope";
import type { Schedule } from "@/types/schedule";

// Serialize Prisma Date -> ISO strings
async function loadSchedules(params: {
  hospitalId: string;
  departmentId?: string;
  role: "admin" | "scheduler" | "staff";
}): Promise<Schedule[]> {
  const { hospitalId, departmentId, role } = params;

  const where =
    role === "admin"
      ? { hospitalId }
      : {
          hospitalId,
          departmentId,
        };

  const rows = await prisma.schedule.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    take: 200,
  });

  return rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    startDate: r.startDate.toISOString(),
    endDate: r.endDate.toISOString(),
  }));
}

export default async function Page() {
  const user = await getServerUser();
  if (!user) redirect("/login");

  const scope = await getUserScope(user.id);

  if (!scope?.hospitalId) {
    redirect("/unauthorized");
  }

  if (
    (scope.role === "scheduler" || scope.role === "staff") &&
    !scope.staff?.departmentId
  ) {
    redirect("/unauthorized");
  }

  const initialSchedules = await loadSchedules({
    hospitalId: scope.hospitalId,
    departmentId: scope.staff?.departmentId ?? undefined,
    role: scope.role,
  });

  return <ScheduleListWrapper initialSchedules={initialSchedules} />;
}
