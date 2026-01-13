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

export async function GET() {
  const auth = await getUser();

  if (!auth?.profile || !auth.profile.hospitalId) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const { hospitalId, role, staffId } = auth.profile;

  let departmentId: string | undefined = undefined;
  if (role !== "admin" && staffId) {
    const s = await prisma.staff.findUnique({
      where: { id: staffId },
      select: { departmentId: true },
    });
    departmentId = s?.departmentId ?? undefined;
  }

  const scheduleWhere =
    role === "admin" ? { hospitalId } : { hospitalId, departmentId };

  const [schedules, latestStaff, latestLeave, latestDemand, latestTemplate] =
    await Promise.all([
      prisma.schedule.findMany({
        where: scheduleWhere,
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
      departmentId
        ? prisma.shiftDemand.aggregate({
            _max: { updatedAt: true },
            where: departmentId ? { departmentId } : { hospitalId },
          })
        : null,
      departmentId
        ? prisma.shiftTemplate.aggregate({
            _max: { updatedAt: true },
            where: { departmentId },
          })
        : null,
    ]);

  const staffTS = latestStaff?._max?.createdAt?.getTime() ?? 0;
  const leaveTS = latestLeave?._max?.updatedAt?.getTime() ?? 0;
  const demandTS = latestDemand?._max?.updatedAt?.getTime() ?? 0;
  const templateTS = latestTemplate?._max?.updatedAt?.getTime() ?? 0;

  const latestGlobalChange = Math.max(staffTS, leaveTS, demandTS, templateTS);

  const response: Schedule[] = schedules.map((s) => {
    const versionDate = s.versions[0]?.createdAt;
    const versionTime = versionDate?.getTime() ?? 0;
    return {
      id: s.id,
      hospitalId: s.hospitalId,
      departmentId: s.departmentId,
      name: s.name ?? undefined,
      status: s.status as Schedule["status"],
      locked: s.locked,
      createdBy: s.createdBy ?? undefined,
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
      startDate: s.startDate.toISOString(),
      endDate: s.endDate.toISOString(),
      latestVersionCreatedAt: s.versions[0]?.createdAt.toISOString(),
      hasChangesDetected: latestGlobalChange > versionTime,
    };
  });

  return NextResponse.json(response);
}
