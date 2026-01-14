import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { JobRole } from "@/generated/prisma";
import { getUser } from "@/lib/get-user";

export const runtime = "nodejs";

interface RouteParams {
  id: string;
}

interface ScheduleRouteContext {
  params: Promise<RouteParams>;
}

export async function GET(_req: NextRequest, context: ScheduleRouteContext) {
  const [params, auth] = await Promise.all([context.params, getUser()]);

  if (!auth?.profile?.hospitalId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { hospitalId } = auth.profile;
  const scheduleId = params.id;

  // FETCH EVERYTHING IN ONE DATABASE TRIP
  const [schedule, versions, constraints, latestChanges] = await Promise.all([
    prisma.schedule.findUnique({
      where: { id: params.id },
      include: {
        jobs: { orderBy: { createdAt: "desc" }, take: 1 },
        department: {
          include: {
            staff: {
              where: {
                role: JobRole.STAFF,
              },
              select: { id: true, name: true },
            },
            shiftTemplates: true,
          },
        },
      },
    }),
    prisma.scheduleVersion.findMany({
      where: { scheduleId: params.id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.dynamicConstraint.findMany({
      where: { scheduleId: params.id },
    }),
    // Combined Aggregation
    Promise.all([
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
        where: { hospitalId },
      }),
    ]),
  ]);

  if (!schedule)
    return NextResponse.json({ error: "Not Found" }, { status: 404 });

  // 2. CALCULATE STALENESS
  // Get the time the latest version was created (if any)
  const latestVersionTime = versions[0]
    ? new Date(versions[0].createdAt).getTime()
    : 0;

  // Get the most recent change from Staff, Leave, or Demand
  const staffTS = latestChanges[0]._max.createdAt
    ? new Date(latestChanges[0]._max.createdAt).getTime()
    : 0;
  const leaveTS = latestChanges[1]._max.updatedAt
    ? new Date(latestChanges[1]._max.updatedAt).getTime()
    : 0;
  const demandTS = latestChanges[2]._max.updatedAt
    ? new Date(latestChanges[2]._max.updatedAt).getTime()
    : 0;

  const latestGlobalChange = Math.max(staffTS, leaveTS, demandTS);

  const hasChangesDetected =
    versions.length > 0 && latestGlobalChange > latestVersionTime;

  const { department, ...scheduleInfo } = schedule;

  return NextResponse.json({
    schedule: {
      ...scheduleInfo,
      staff: department?.staff ?? [],
      shiftTemplates: department?.shiftTemplates ?? [],
    },
    versions,
    constraints,
    latestChanges: {
      staff: latestChanges[0]._max.createdAt,
      leave: latestChanges[1]._max.updatedAt,
      demand: latestChanges[2]._max.updatedAt,
    },
    hasChangesDetected,
  });
}

export async function DELETE(_req: NextRequest, context: ScheduleRouteContext) {
  try {
    const [params, auth] = await Promise.all([context.params, getUser()]);

    if (auth?.profile?.role !== "scheduler") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await prisma.schedule.delete({ where: { id: params.id } });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("DELETE Schedule Error:", err);
    return NextResponse.json({ error: "Failed to delete" }, { status: 500 });
  }
}
