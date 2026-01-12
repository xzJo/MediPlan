// app/[locale]/scheduler/manage-shifts/page.tsx
import { getUser } from "@/lib/get-user";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import ManageShiftsClient from "./ManageShiftsClient";

export const runtime = "nodejs";

export default async function ManageShiftsPage() {
  const userData = await getUser();

  if (!userData?.profile?.hospitalId || userData.profile.role !== "scheduler") {
    return redirect("/unauthorized");
  }

  const { hospitalId } = userData.profile;

  const today = new Date();
  const nextWeek = new Date(today);
  nextWeek.setDate(today.getDate() + 6);

  const dateFrom = today.toISOString().split("T")[0];
  const dateTo = nextWeek.toISOString().split("T")[0];

  const [department, templatesRaw, demandsRaw] = await Promise.all([
    prisma.department.findFirst({
      where: { hospitalId },
      select: { id: true },
    }),
    prisma.shiftTemplate.findMany({
      where: { hospitalId },
      orderBy: { code: "asc" },
    }),
    prisma.shiftDemand.findMany({
      where: {
        hospitalId,
        date: {
          gte: new Date(dateFrom),
          lte: new Date(dateTo),
        },
      },
      orderBy: [{ date: "asc" }],
    }),
  ]);

  if (!department) {
    return (
      <div className="p-6 text-muted-foreground">No department found.</div>
    );
  }

  const templates = JSON.parse(JSON.stringify(templatesRaw));
  const demands = JSON.parse(JSON.stringify(demandsRaw));

  return (
    <ManageShiftsClient
      departmentId={department.id}
      initialTemplates={templates}
      initialDemands={demands}
      initialDateRange={{ from: dateFrom, to: dateTo }}
    />
  );
}
