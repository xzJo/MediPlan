import LeaveRequestClient from "./LeaveRequestClient";
import type { InfiniteData } from "@tanstack/react-query";
import type { PageResponse } from "./LeaveRequestClient";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/get-user";

export default async function LeaveTimeOffPage() {
  const auth = await getUser();
  if (!auth?.user) redirect("/login");

  const { profile } = auth;
  if (!profile?.hospitalId) {
    redirect("/unauthorized");
  }

  const hospitalId = profile.hospitalId;

  // Initial empty data for React Query
  const initialData: InfiniteData<PageResponse, string | undefined> = {
    pageParams: [undefined],
    pages: [],
  };

  return (
    <LeaveRequestClient initialData={initialData} hospitalId={hospitalId} />
  );
}
