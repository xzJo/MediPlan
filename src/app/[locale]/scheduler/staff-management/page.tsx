// app/[locale]/staff-management/page.tsx
import { StaffListClient } from "./StaffListClient";
import { getUser } from "@/lib/get-user";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";

export const runtime = "nodejs";

interface StaffListPageProps {
  params: Promise<{ locale: string }>;
}

export const revalidate = 300;

export default async function StaffListPage({ params }: StaffListPageProps) {
  const { locale } = await params;

  const userData = await getUser();
  if (!userData?.profile?.hospitalId) redirect("/login");

  const { hospitalId } = userData.profile;

  const [staffRaw, departments, levels] = await Promise.all([
    prisma.staff.findMany({
      where: { hospitalId, role: "STAFF" },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        role: true,
        staffId: true,
        email: true,
        phone: true,
        experience: true,
        departmentId: true,
        levelId: true,
        department: { select: { name: true } },
        level: { select: { name: true } },
        invites: {
          orderBy: { expiresAt: "desc" },
          take: 1,
          select: { status: true },
        },
      },
    }),

    prisma.department.findMany({
      where: { hospitalId },
      orderBy: { name: "asc" },
    }),
    prisma.level.findMany({ where: { hospitalId }, orderBy: { name: "asc" } }),
  ]);

  const staff = staffRaw.map((person) => ({
    ...person,
    departmentName: person.department?.name || null,
    levelName: person.level?.name || null,
    latestInviteStatus: person.invites[0]?.status || null,
    department: undefined,
    level: undefined,
    invites: undefined,
  }));

  const staffSerialized = JSON.parse(JSON.stringify(staff));

  return (
    <StaffListClient
      initialStaff={staffSerialized}
      initialDepartments={departments}
      initialLevels={levels}
      initialCanInvite={userData.profile.role === "scheduler"}
      locale={locale}
    />
  );
}
