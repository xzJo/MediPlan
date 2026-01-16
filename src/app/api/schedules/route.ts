// mediplan/mediplan/src/app/api/schedules/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { AppRole } from "@/generated/prisma";
import { getUser } from "@/lib/get-user";
import type { Schedule } from "@/types/schedule";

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

export async function GET(req: NextRequest) {
  try {
    const auth = await getUser();
    if (!auth?.profile?.hospitalId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { hospitalId } = auth.profile;
    const { searchParams } = new URL(req.url);
    const departmentId = searchParams.get("departmentId");
    const role = searchParams.get("role") || "scheduler";

    const where =
      role === "scheduler"
        ? { hospitalId }
        : { hospitalId, departmentId: departmentId || undefined };

    const [rows, latestStaff, latestLeave, latestDemand, latestTemplate] =
      await Promise.all([
        prisma.schedule.findMany({
          where,
          orderBy: { updatedAt: "desc" },
          take: 50,
          include: {
            versions: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: { createdAt: true },
            },
          },
        }),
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
          where: departmentId ? { departmentId } : { hospitalId },
        }),
        prisma.shiftTemplate.aggregate({
          _max: { updatedAt: true },
          where: departmentId ? { departmentId } : { hospitalId },
        }),
      ]);

    const staffTS = latestStaff?._max?.createdAt?.getTime() ?? 0;
    const leaveTS = latestLeave?._max?.updatedAt?.getTime() ?? 0;
    const demandTS = latestDemand?._max?.updatedAt?.getTime() ?? 0;
    const templateTS = latestTemplate?._max?.updatedAt?.getTime() ?? 0;
    const latestGlobalChange = Math.max(staffTS, leaveTS, demandTS, templateTS);

    const schedules = rows.map((r) => {
      const versionTime = r.versions[0]?.createdAt.getTime() ?? 0;
      return {
        id: r.id,
        hospitalId: r.hospitalId,
        departmentId: r.departmentId,
        name: r.name ?? undefined,
        status: r.status,
        locked: r.locked,
        createdBy: r.createdBy ?? undefined,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        startDate: r.startDate.toISOString(),
        endDate: r.endDate.toISOString(),
        latestVersionCreatedAt:
          r.versions[0]?.createdAt.toISOString() ?? undefined,
        hasChangesDetected: latestGlobalChange > versionTime,
      };
    });

    return NextResponse.json(schedules);
  } catch (error) {
    console.error("Error fetching schedules:", error);
    return NextResponse.json(
      { error: "Failed to fetch schedules" },
      { status: 500 }
    );
  }
}
