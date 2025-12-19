import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { LeaveRequestDecisionSchema } from "@/lib/schemas/leaveRequests";
import { AppRole, JobRole } from "@/generated/prisma";
import { supabaseServer } from "@/lib/supabaseServer";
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
  staff: { id: string; role: JobRole; departmentId: string | null } | null;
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

function getDatesBetween(start: Date, end: Date): Date[] {
  const dates: Date[] = [];
  const current = new Date(start);
  while (current <= end) {
    dates.push(new Date(current));
    current.setDate(current.getDate() + 1);
  }
  return dates;
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const role = await getUserRole();

    if (!role) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (role !== "scheduler") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const userContext = await getUserContext();

    const { id } = await ctx.params;
    const body = await req.json();
    const validationResult = LeaveRequestDecisionSchema.safeParse(body);

    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: validationResult.error.issues,
        },
        { status: 400 }
      );
    }

    const decision = validationResult.data;

    // Get managed departments
    let managedDepartmentIds: string[] = [];
    if (userContext.role === "admin") {
      const departments = await prisma.department.findMany({
        where: { hospitalId: userContext.hospitalId },
        select: { id: true },
      });
      managedDepartmentIds = departments.map((d) => d.id);
    } else if (userContext.staff?.departmentId) {
      managedDepartmentIds = [userContext.staff.departmentId];
    } else {
      return NextResponse.json(
        { error: "No managed departments" },
        { status: 403 }
      );
    }

    // Get the leave request
    const leaveRequest = await prisma.leaveRequest.findUnique({
      where: { id },
      include: {
        staff: { select: { departmentId: true } },
      },
    });

    if (!leaveRequest) {
      return NextResponse.json(
        { error: "Leave request not found" },
        { status: 404 }
      );
    }

    // Check if in managed departments
    if (
      !leaveRequest.staff?.departmentId ||
      !managedDepartmentIds.includes(leaveRequest.staff.departmentId)
    ) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    // Idempotency: check current status
    if (leaveRequest.status !== "PENDING") {
      return NextResponse.json(
        { error: `Request is already ${leaveRequest.status.toLowerCase()}` },
        { status: 409 }
      );
    }

    // Use transaction
    await prisma.$transaction(async (tx) => {
      // Update leave request status
      await tx.leaveRequest.update({
        where: { id },
        data: {
          status: decision.status,
          reason: decision.reason,
        },
      });

      // If APPROVED, create unavailabilities
      if (decision.status === "APPROVED") {
        const dates = getDatesBetween(
          leaveRequest.startDate,
          leaveRequest.endDate || leaveRequest.startDate
        );

        const unavailabilities = dates.map((date) => ({
          hospitalId: leaveRequest.hospitalId,
          staffId: leaveRequest.staffId,
          date,
          templateId: leaveRequest.kind === "PARTIAL" ? null : null, // For PARTIAL, still null as per assumption
          type: "LEAVE",
          reason: decision.reason,
          leaveRequestId: id,
        }));

        await tx.unavailability.createMany({
          data: unavailabilities,
        });
      }
    });

    // Broadcast the decision update to realtime channel
    await supabaseServer
      .channel(`leave-requests:hospital-${userContext.hospitalId}`)
      .send({
        type: "broadcast",
        event: "update",
        payload: {
          leaveRequest: {
            id,
            status: decision.status,
            reason: decision.reason,
          },
        },
      });

    return NextResponse.json({ message: "Decision processed" });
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
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
