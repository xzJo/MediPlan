// app/api/schedules/leave-requests/route.ts
import { NextRequest, NextResponse } from "next/server";
import { getUser } from "@/lib/get-user";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    // 1. Verify authentication
    const userData = await getUser();
    if (!userData?.profile?.hospitalId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { hospitalId } = userData.profile;

    // 2. Parse query parameters
    const { searchParams } = new URL(req.url);
    const limit = parseInt(searchParams.get("limit") || "20", 10);
    const cursor = searchParams.get("cursor");
    const status = searchParams.get("status");

    // 3. Build where clause with proper typing
    const where: Prisma.LeaveRequestWhereInput = {
      hospitalId,
    };

    if (status && status !== "all") {
      where.status = status as Prisma.EnumLeaveStatusFilter;
    }

    if (cursor) {
      where.id = { gt: cursor };
    }

    // 4. Fetch leave requests
    const requestsRaw = await prisma.leaveRequest.findMany({
      where,
      take: limit,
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

    // 5. Transform data
    const requests = requestsRaw.map((r) => ({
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
        department: r.staff.department
          ? { name: r.staff.department.name }
          : null,
      },
    }));

    // 6. Determine if there are more pages
    const hasNextPage = requests.length === limit;
    const nextCursor = hasNextPage ? requests[requests.length - 1].id : null;

    // 7. Return paginated response
    return NextResponse.json({
      requests,
      nextCursor,
      hasNextPage,
    });
  } catch (error) {
    console.error("Error fetching leave requests:", error);
    return NextResponse.json(
      { error: "Failed to fetch leave requests" },
      { status: 500 }
    );
  }
}
