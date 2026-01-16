// src/app/[locale]/scheduler/schedules/page.tsx
import React from "react";
import { prisma } from "@/server/prisma";
import ScheduleListWrapper from "./ScheduleListWrapper";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/get-user";
import type { UserContext } from "@/types/schedule";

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

  const userContext: UserContext = {
    hospitalId: profile.hospitalId,
    departmentId: deptId,
    userId: auth.user.id,
  };

  return (
    <ScheduleListWrapper
      initialSchedules={[]}
      userContext={userContext}
      role={profile.role}
    />
  );
}
