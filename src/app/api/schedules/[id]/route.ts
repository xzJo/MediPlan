import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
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

  // FETCH EVERYTHING IN ONE DATABASE TRIP
  const [schedule, versions, constraints, latestChanges] = await Promise.all([
    prisma.schedule.findUnique({
      where: { id: params.id },
      include: { jobs: { orderBy: { createdAt: "desc" }, take: 1 } },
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

  return NextResponse.json({
    schedule,
    versions,
    constraints,
    latestChanges: {
      staff: latestChanges[0]._max.createdAt,
      leave: latestChanges[1]._max.updatedAt,
      demand: latestChanges[2]._max.updatedAt,
    },
  });
}

export async function DELETE(_req: NextRequest, context: ScheduleRouteContext) {
  try {
    const [params, auth] = await Promise.all([context.params, getUser()]);

    if (auth?.profile?.role !== "scheduler") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Security: ensure the schedule belongs to the user's hospital
    const schedule = await prisma.schedule.findUnique({
      where: { id: params.id },
      select: { hospitalId: true },
    });

    if (schedule?.hospitalId !== auth.profile.hospitalId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await prisma.schedule.delete({ where: { id: params.id } });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("DELETE Schedule Error:", err);
    return NextResponse.json({ error: "Failed to delete" }, { status: 500 });
  }
}
