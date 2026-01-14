// src/app/[locale]/scheduler/schedules/page.tsx
import React from "react";
import { prisma } from "@/server/prisma";
import ScheduleListWrapper from "./ScheduleListWrapper";
import { redirect } from "next/navigation";
import type { Schedule } from "@/types/schedule";
import { getUser } from "@/lib/get-user";
import type { UserContext } from "@/types/schedule";

async function loadSchedules(params: {
  hospitalId: string;
  departmentId?: string;
  role: string;
}): Promise<Schedule[]> {
  const { hospitalId, departmentId, role } = params;

  const where =
    role === "scheduler"
      ? { hospitalId }
      : {
          hospitalId,
          departmentId,
        };

  const [rows, latestStaff, latestLeave, latestDemand, latestTemplate] =
    await Promise.all([
      prisma.schedule.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        take: 50,
        include: {
          versions: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { createdAt: true },
          },
        },
      }),
      prisma.staff.aggregate({
        _max: { createdAt: true },
        where: { hospitalId },
      }),
      prisma.leaveRequest.aggregate({
        _max: { updatedAt: true },
        where: { hospitalId },
      }),
      prisma.shiftDemand.aggregate({
        _max: { updatedAt: true },
        where: departmentId ? { departmentId } : { hospitalId },
      }),
      prisma.shiftTemplate.aggregate({
        _max: { updatedAt: true },
        where: departmentId ? { departmentId } : { hospitalId },
      }),
    ]);

  const staffTS = latestStaff?._max?.createdAt?.getTime() ?? 0;
  const leaveTS = latestLeave?._max?.updatedAt?.getTime() ?? 0;
  const demandTS = latestDemand?._max?.updatedAt?.getTime() ?? 0;
  const templateTS = latestTemplate?._max?.updatedAt?.getTime() ?? 0;

  const latestGlobalChange = Math.max(staffTS, leaveTS, demandTS, templateTS);

  return rows.map((r) => {
    const versionTime = r.versions[0]?.createdAt.getTime() ?? 0;

    return {
      id: r.id,
      hospitalId: r.hospitalId,
      departmentId: r.departmentId,
      name: r.name ?? undefined,
      status: r.status as Schedule["status"],
      locked: r.locked,
      createdBy: r.createdBy ?? undefined,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      startDate: r.startDate.toISOString(),
      endDate: r.endDate.toISOString(),
      latestVersionCreatedAt:
        r.versions[0]?.createdAt.toISOString() ?? undefined,
      hasChangesDetected: latestGlobalChange > versionTime,
    };
  });
}

export default async function Page() {
  const auth = await getUser();
  if (!auth?.user) redirect("/login");

  const { profile } = auth;

  if (!profile?.hospitalId) {
    redirect("/unauthorized");
  }

  let deptId: string | undefined;

  if (profile.staffId) {
    const staff = await prisma.staff.findUnique({
      where: { id: profile.staffId },
      select: { departmentId: true },
    });
    deptId = staff?.departmentId ?? undefined;
  }

  const initialSchedules = await loadSchedules({
    hospitalId: profile.hospitalId,
    departmentId: deptId,
    role: profile.role,
  });

  const userContext: UserContext = {
    hospitalId: profile.hospitalId,
    departmentId: deptId,
    userId: auth.user.id,
  };

  return (
    <ScheduleListWrapper
      initialSchedules={initialSchedules}
      userContext={userContext}
    />
  );
}
