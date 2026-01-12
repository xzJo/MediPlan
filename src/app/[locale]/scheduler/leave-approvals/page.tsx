// app/[locale]/scheduler/leave-approvals/page.tsx
import { getUser } from "@/lib/get-user";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import LeaveApprovalsClient from "./LeaveApprovalsClient";

export const runtime = "nodejs";

export default async function LeaveApprovalsPage() {
  const userData = await getUser();
  if (!userData?.profile?.hospitalId) return redirect("/login");

  const { hospitalId } = userData.profile;

  const requestsRaw = await prisma.leaveRequest.findMany({
    where: { hospitalId },
    take: 20,
    orderBy: { id: "asc" },
    select: {
      id: true,
      kind: true,
      status: true,
      startDate: true,
      endDate: true,
      reason: true,
      createdAt: true,
      staff: {
        select: {
          name: true,
          email: true,
          department: {
            select: { name: true },
          },
        },
      },
    },
  });

  const initialRequests = requestsRaw.map((r) => ({
    id: r.id,
    kind: r.kind,
    status: r.status,
    startDate: r.startDate.toISOString(),
    endDate: r.endDate ? r.endDate.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    reason: r.reason,
    staff: {
      name: r.staff.name || "Unknown",
      email: r.staff.email,
      department: r.staff.department ? { name: r.staff.department.name } : null,
    },
  }));

  const initialData = {
    pages: [
      {
        requests: initialRequests,
        nextCursor:
          initialRequests.length === 20 ? initialRequests[19].id : null,
        hasNextPage: initialRequests.length === 20,
      },
    ],
    pageParams: [undefined],
  };

  return (
    <LeaveApprovalsClient initialData={initialData} hospitalId={hospitalId} />
  );
}
