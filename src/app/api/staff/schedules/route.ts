// src/app/api/staff/schedules/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { AppRole, StatusSchedule } from "@/generated/prisma";
import { Assignment } from "@/types/schedule";
import { Prisma } from "@/generated/prisma";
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

function validateDate(dateStr: string): Date {
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) {
    throw new Error("Invalid date format");
  }
  return date;
}

export async function GET(req: NextRequest) {
  try {
    const role = await getUserRole();

    if (!role) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (role !== "staff") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // 1) Get current user context
    const userContext = await getUserContext();

    // 2) Validate user has staff role
    if (userContext.role !== AppRole.staff || !userContext.staff) {
      return NextResponse.json(
        { error: "Unauthorized: staff role required" },
        { status: 403 }
      );
    }

    if (!userContext.staff.departmentId) {
      return NextResponse.json(
        { error: "Staff department not found" },
        { status: 400 }
      );
    }

    // 3) Parse and validate query params
    const { searchParams } = new URL(req.url);
    const startParam = searchParams.get("start");
    const endParam = searchParams.get("end");

    if (!startParam || !endParam) {
      return NextResponse.json(
        { error: "Missing required query parameters: start and end" },
        { status: 400 }
      );
    }

    let startDate: Date;
    let endDate: Date;

    try {
      startDate = validateDate(startParam);
      endDate = validateDate(endParam);
    } catch {
      return NextResponse.json(
        { error: "Invalid date format. Use YYYY-MM-DD" },
        { status: 400 }
      );
    }

    if (startDate > endDate) {
      return NextResponse.json(
        { error: "Start date must be before or equal to end date" },
        { status: 400 }
      );
    }

    // 4) Fetch assignments with filters
    const assignments = (await prisma.assignment.findMany({
      where: {
        hospitalId: userContext.hospitalId,
        departmentId: userContext.staff.departmentId,
        date: {
          gte: startDate,
          lte: endDate,
        },
        scheduleVersion: {
          isPublished: true,
          schedule: {
            status: StatusSchedule.POSTED,
          },
        },
      },
      include: {
        staff: {
          select: {
            name: true,
          },
        },
        template: {
          select: {
            code: true,
            startMinute: true,
            endMinute: true,
          },
        },
      },
      orderBy: [{ date: "asc" }, { staff: { name: "asc" } }],
    })) as Prisma.AssignmentGetPayload<{
      include: {
        staff: { select: { name: true } };
        template: {
          select: { code: true; startMinute: true; endMinute: true };
        };
      };
    }>[];

    // 5) Format response
    const formattedAssignments: Assignment[] = assignments.map(
      (assignment) => ({
        id: assignment.id,
        hospitalId: assignment.hospitalId,
        staffId: assignment.staffId,
        staffName: assignment.staff.name,
        date: assignment.date.toISOString().split("T")[0], // YYYY-MM-DD
        templateId: assignment.templateId,
        templateCode: assignment.template.code,
        departmentId: assignment.departmentId,
        scheduleVersionId: assignment.scheduleVersionId,
        locked: assignment.locked,
        note: assignment.note,
        code: assignment.template.code,
        startMinute: assignment.template.startMinute,
        endMinute: assignment.template.endMinute,
      })
    );

    return NextResponse.json({ assignments: formattedAssignments });
  } catch (error: unknown) {
    console.error("Get staff schedules error:", error);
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
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
