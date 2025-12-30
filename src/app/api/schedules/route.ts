// mediplan/mediplan/src/app/api/schedules/route.ts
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

async function getUserContext(): Promise<UserContext> {
  const raw = await cookies();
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

export async function POST(req: NextRequest) {
  try {
    const userContext = await getUserContext();

    const body = await req.json();
    const { hospitalId, departmentId, name, startDate, endDate, createdBy } =
      body;

    if (!hospitalId || !departmentId || !startDate || !endDate)
      return NextResponse.json(
        { success: false, error: "Missing required fields" },
        { status: 400 }
      );

    // Check if user belongs to the same hospital
    if (hospitalId !== userContext.hospitalId) {
      return NextResponse.json(
        { success: false, error: "Forbidden" },
        { status: 403 }
      );
    }

    const schedule = await prisma.schedule.create({
      data: {
        hospitalId,
        departmentId,
        name,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        createdBy,
      },
    });

    return NextResponse.json({ success: true, data: schedule });
  } catch (error: unknown) {
    console.error("Error creating schedule:", error);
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
      { success: false, error: "Failed to create schedule" },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    const role = await getUserRole();

    if (!role) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (role !== "scheduler") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const userContext = await getUserContext();

    // Fetch schedules for the user's hospital
    const schedules = await prisma.schedule.findMany({
      where: { hospitalId: userContext.hospitalId },
      include: {
        versions: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    // Calculate latest staff change timestamp (using createdAt)
    const latestStaffUpdatedAt = await prisma.staff.aggregate({
      where: { hospitalId: userContext.hospitalId },
      _max: { createdAt: true },
    });

    // For each schedule, calculate timestamps
    const schedulesWithTimestamps = await Promise.all(
      schedules.map(async (schedule) => {
        const latestUnavailabilityUpdatedAt =
          await prisma.leaveRequest.aggregate({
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

        const latestShiftTemplateUpdatedAt =
          await prisma.shiftTemplate.aggregate({
            where: { departmentId: schedule.departmentId },
            _max: { updatedAt: true },
          });

        const latestShiftDemandUpdatedAt = await prisma.shiftDemand.aggregate({
          where: {
            departmentId: schedule.departmentId,
            date: { gte: schedule.startDate, lte: schedule.endDate },
          },
          _max: { updatedAt: true },
        });

        return {
          ...schedule,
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
      })
    );

    // Return the schedules in a JSON response
    return NextResponse.json(schedulesWithTimestamps);
  } catch (error: unknown) {
    console.error("Error fetching schedules:", error);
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
      { success: false, error: "Failed to fetch schedules" },
      { status: 500 }
    );
  }
}
