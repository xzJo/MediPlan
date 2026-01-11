// mediplan/mediplan/src/app/api/schedules/[id]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { AppRole } from "@/generated/prisma";
import { getUserRole } from "@/lib/auth/getUserRole";

export const runtime = "nodejs";

type CookieValue = { value?: string } | undefined;
type CookieStoreLike = {
  get: (name: string) => CookieValue;
  set?: (name: string, value: string, options?: CookieOptions) => void;
};

function isWritable(
  store: CookieStoreLike
): store is Required<CookieStoreLike> {
  return typeof store.set === "function";
}

interface UserContext {
  userId: string;
  hospitalId: string;
  role: AppRole;
  staff: { id: string; role: string; departmentId: string | null } | null;
}

interface RouteParams {
  id: string;
}

interface ScheduleRouteContext {
  params: Promise<RouteParams>;
}

async function getUserContext(): Promise<UserContext> {
  // cookies() is synchronous
  const raw = cookies();
  const cookieStore = raw as unknown as CookieStoreLike;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options?: CookieOptions) {
          if (isWritable(cookieStore)) cookieStore.set(name, value, options);
        },
        remove(name: string, options?: CookieOptions) {
          if (isWritable(cookieStore))
            cookieStore.set(name, "", { ...options, maxAge: 0 });
        },
      },
    }
  );

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new Error("notAuthenticated");
  }

  const profile = await prisma.profile.findUnique({
    where: { id: user.id },
    include: { staff: true },
  });

  if (!profile?.hospitalId) throw new Error("hospitalNotFound");

  return {
    userId: user.id,
    hospitalId: profile.hospitalId,
    role: profile.role,
    staff: profile.staff,
  };
}

export async function GET(_req: NextRequest, context: ScheduleRouteContext) {
  try {
    const role = await getUserRole();

    if (!role) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (role !== "scheduler") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const userContext = await getUserContext();
    const { id: scheduleId } = await context.params;

    const schedule = await prisma.schedule.findUnique({
      where: { id: scheduleId },
      include: {
        constraints: true,
        versions: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        jobs: true,
        department: {
          include: {
            staff: {
              select: {
                id: true,
                name: true,
                role: true,
              },
            },
          },
        },
      },
    });

    if (!schedule)
      return NextResponse.json(
        { success: false, error: "Schedule not found" },
        { status: 404 }
      );

    if (schedule.hospitalId !== userContext.hospitalId) {
      return NextResponse.json(
        { success: false, error: "Forbidden" },
        { status: 403 }
      );
    }

    const latestUnavailabilityUpdatedAt = await prisma.leaveRequest.aggregate({
      where: {
        hospitalId: schedule.hospitalId,
        status: "APPROVED",
        OR: [
          {
            AND: [
              { startDate: { lte: schedule.endDate } },
              { endDate: { gte: schedule.startDate } },
            ],
          },
          {
            AND: [
              { startDate: { lte: schedule.endDate } },
              { endDate: null },
              { startDate: { gte: schedule.startDate } },
            ],
          },
        ],
      },
      _max: {
        updatedAt: true,
      },
    });

    const latestStaffUpdatedAt = await prisma.staff.aggregate({
      where: {
        hospitalId: schedule.hospitalId,
        departmentId: schedule.departmentId,
      },
      _max: {
        createdAt: true,
      },
    });

    const latestShiftTemplateUpdatedAt = await prisma.shiftTemplate.aggregate({
      where: {
        hospitalId: schedule.hospitalId,
        departmentId: schedule.departmentId,
      },
      _max: {
        updatedAt: true,
      },
    });

    const latestShiftDemandUpdatedAt = await prisma.shiftDemand.aggregate({
      where: {
        departmentId: schedule.departmentId,
        date: { gte: schedule.startDate, lte: schedule.endDate },
      },
      _max: {
        updatedAt: true,
      },
    });

    const staffData = (schedule.department?.staff ?? [])
      .filter((s) => s.role === "STAFF")
      .map(({ id, name }) => ({ id, name }));

    const responseData = {
      ...schedule,
      staff: staffData,
      latestUnavailabilityUpdatedAt:
        latestUnavailabilityUpdatedAt._max.updatedAt?.toISOString() || null,
      latestVersionCreatedAt:
        schedule.versions[0]?.createdAt?.toISOString() || null,
      latestStaffUpdatedAt:
        latestStaffUpdatedAt._max.createdAt?.toISOString() || null,
      latestShiftTemplateUpdatedAt:
        latestShiftTemplateUpdatedAt._max.updatedAt?.toISOString() || null,
      latestShiftDemandUpdatedAt:
        latestShiftDemandUpdatedAt._max.updatedAt?.toISOString() || null,
    };

    return NextResponse.json(responseData);
  } catch (error: unknown) {
    console.error(error);
    const err = error as Error;
    if (err.message === "notAuthenticated") {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    if (err.message === "hospitalNotFound") {
      return NextResponse.json(
        { error: "Hospital not found" },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE(_req: NextRequest, context: ScheduleRouteContext) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;

  try {
    await prisma.schedule.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Failed to delete schedule:", err);

    return NextResponse.json(
      { success: false, error: "Failed to delete schedule" },
      { status: 500 }
    );
  }
}
