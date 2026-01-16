// app/[locale]/scheduler/staff-management/page.tsx
import { StaffListClient } from "./StaffListClient";
import { getUser } from "@/lib/get-user";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";

export const runtime = "nodejs";

interface StaffListPageProps {
  params: Promise<{ locale: string }>;
}

export default async function StaffListPage({ params }: StaffListPageProps) {
  const { locale } = await params;

  const userData = await getUser();
  if (!userData?.profile?.hospitalId) redirect("/login");

  const { hospitalId } = userData.profile;

  const [departments, levels] = await Promise.all([
    prisma.department.findMany({
      where: { hospitalId },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.level.findMany({
      where: { hospitalId },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  return (
    <StaffListClient
      initialStaff={[]}
      initialDepartments={departments}
      initialLevels={levels}
      initialCanInvite={userData.profile.role === "scheduler"}
      locale={locale}
    />
  );
}
