import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { LeaveRequestDecisionSchema } from "@/lib/schemas/leaveRequests";
import { supabaseServer } from "@/lib/supabaseServer";

export const runtime = "nodejs";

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
    const cookieStorePromise = cookies();
    const bodyPromise = req.json();
    const paramsPromise = ctx.params;

    const [cookieStore, body, { id }] = await Promise.all([
      cookieStorePromise,
      bodyPromise,
      paramsPromise,
    ]);

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: { getAll: () => cookieStore.getAll(), setAll: () => {} },
      }
    );

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const validationResult = LeaveRequestDecisionSchema.safeParse(body);
    if (!validationResult.success) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }
    const decision = validationResult.data;

    const [profile, leaveRequest] = await Promise.all([
      prisma.profile.findUnique({
        where: { id: user.id },
        select: {
          hospitalId: true,
          role: true,
          staff: { select: { role: true, departmentId: true } },
        },
      }),
      prisma.leaveRequest.findUnique({
        where: { id },
        select: {
          id: true,
          status: true,
          staffId: true,
          hospitalId: true,
          startDate: true,
          endDate: true,
          kind: true,
          staff: { select: { departmentId: true } },
        },
      }),
    ]);

    if (!profile || !profile.hospitalId) {
      return NextResponse.json({ error: "Profile not found" }, { status: 401 });
    }
    if (!leaveRequest) {
      return NextResponse.json({ error: "Request not found" }, { status: 404 });
    }

    const isScheduler =
      profile.role === "scheduler" && profile.staff?.role === "SCHEDULER";

    if (!isScheduler) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (isScheduler) {
      const schedulerDeptId = profile.staff?.departmentId;
      const requestDeptId = leaveRequest.staff?.departmentId;
      if (!schedulerDeptId || schedulerDeptId !== requestDeptId) {
        return NextResponse.json(
          { error: "Wrong department" },
          { status: 403 }
        );
      }
    }

    if (leaveRequest.status !== "PENDING") {
      return NextResponse.json(
        { error: `Request is already ${leaveRequest.status}` },
        { status: 409 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.leaveRequest.update({
        where: { id },
        data: { status: decision.status, reason: decision.reason },
      });

      if (decision.status === "APPROVED") {
        const dates = getDatesBetween(
          leaveRequest.startDate,
          leaveRequest.endDate || leaveRequest.startDate
        );

        const unavailabilities = dates.map((date) => ({
          hospitalId: leaveRequest.hospitalId,
          staffId: leaveRequest.staffId,
          date,
          templateId: null,
          type: "LEAVE" as const,
          reason: decision.reason,
          leaveRequestId: id,
        }));

        if (unavailabilities.length > 0) {
          await tx.unavailability.createMany({ data: unavailabilities });
        }
      }
    });

    supabaseServer
      .channel(`leave-requests:hospital-${profile.hospitalId}`)
      .send({
        type: "broadcast",
        event: "update",
        payload: { leaveRequest: { id, status: decision.status } },
      })
      .catch((err) => console.error("Broadcast failed", err));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Decision Error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
