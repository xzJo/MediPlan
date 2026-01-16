// app/[locale]/scheduler/leave-approvals/page.tsx
import { getUser } from "@/lib/get-user";
import { redirect } from "next/navigation";
import LeaveApprovalsClient from "./LeaveApprovalsClient";

export const runtime = "nodejs";

export default async function LeaveApprovalsPage() {
  // 1. Only check authentication
  const userData = await getUser();
  if (!userData?.profile?.hospitalId) return redirect("/login");

  const { hospitalId } = userData.profile;

  // 2. Pass empty initial data - client will fetch
  const initialData = {
    pages: [],
    pageParams: [undefined],
  };

  return (
    <LeaveApprovalsClient initialData={initialData} hospitalId={hospitalId} />
  );
}
