// app/api/staff/route.ts
import { fetchStaffList } from "@/app/[locale]/scheduler/staff-management/actions";

export async function GET() {
  const staff = await fetchStaffList();
  return Response.json(staff);
}
