// api/leave-requests/[id]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { UpdateLeaveRequestSchema } from "@/lib/schemas/leaveRequests";
import { AppRole, JobRole } from "@/generated/prisma";
import { supabaseServer } from "@/lib/supabaseServer";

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

async function checkOverlaps(
  staffId: string,
  startDate: Date,
  endDate: Date | null,
  excludeId: string
): Promise<boolean> {
  const where: Record<string, unknown> = {
    staffId,
    status: { in: ["PENDING", "APPROVED"] },
    id: { not: excludeId },
  };

  const existingRequests = await prisma.leaveRequest.findMany({
    where,
    select: { startDate: true, endDate: true },
  });

  for (const req of existingRequests) {
    const reqStart = new Date(req.startDate);
    const reqEnd = req.endDate ? new Date(req.endDate) : reqStart;

    // Check overlap
    if (startDate <= reqEnd && (endDate || startDate) >= reqStart) {
      return true;
    }
  }

  return false;
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const userContext = await getUserContext();

    if (!userContext.staff) {
      return NextResponse.json(
        { error: "Staff profile required" },
        { status: 403 }
      );
    }

    const { id } = await ctx.params;
    const body = await req.json();
    const validationResult = UpdateLeaveRequestSchema.safeParse(body);

    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: validationResult.error.issues,
        },
        { status: 400 }
      );
    }

    // Get existing request
    const existingRequest = await prisma.leaveRequest.findUnique({
      where: { id },
    });

    if (!existingRequest) {
      return NextResponse.json(
        { error: "Leave request not found" },
        { status: 404 }
      );
    }

    // Check ownership
    if (existingRequest.staffId !== userContext.staff.id) {
      return NextResponse.json({ error: "Not authorized" }, { status: 403 });
    }

    // Only allow editing if pending
    if (existingRequest.status !== "PENDING") {
      return NextResponse.json(
        { error: "Can only edit pending requests" },
        { status: 400 }
      );
    }

    const updateData = validationResult.data;

    // If updating dates, validate
    let newStartDate = existingRequest.startDate;
    let newEndDate = existingRequest.endDate;

    if (body.startDate) {
      newStartDate = new Date(body.startDate);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (newStartDate < today) {
        return NextResponse.json(
          { error: "Start date must be today or in the future" },
          { status: 400 }
        );
      }
    }

    if (body.endDate !== undefined) {
      newEndDate = body.endDate ? new Date(body.endDate) : null;
      if (newEndDate && newStartDate > newEndDate) {
        return NextResponse.json(
          { error: "End date must be on or after start date" },
          { status: 400 }
        );
      }
    }

    // Check overlaps if dates changed
    if (body.startDate || body.endDate !== undefined) {
      const hasOverlap = await checkOverlaps(
        userContext.staff.id,
        newStartDate,
        newEndDate,
        id
      );

      if (hasOverlap) {
        return NextResponse.json(
          { error: "Overlapping leave request exists" },
          { status: 409 }
        );
      }
    }

    // Update request
    const updatedRequest = await prisma.leaveRequest.update({
      where: { id },
      data: {
        ...updateData,
        startDate: body.startDate ? newStartDate : undefined,
        endDate: body.endDate !== undefined ? newEndDate : undefined,
      },
      include: {
        staff: { select: { name: true, email: true } },
      },
    });

    // Broadcast the update to realtime channel
    await supabaseServer
      .channel(`leave-requests:hospital-${userContext.hospitalId}`)
      .send({
        type: "broadcast",
        event: "update",
        payload: { leaveRequest: updatedRequest },
      });

    return NextResponse.json({ request: updatedRequest });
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

export async function DELETE(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const userContext = await getUserContext();

    if (!userContext.staff) {
      return NextResponse.json(
        { error: "Staff profile required" },
        { status: 403 }
      );
    }

    const { id } = await ctx.params;

    // Get existing request
    const existingRequest = await prisma.leaveRequest.findUnique({
      where: { id },
    });

    if (!existingRequest) {
      return NextResponse.json(
        { error: "Leave request not found" },
        { status: 404 }
      );
    }

    // Check ownership
    if (existingRequest.staffId !== userContext.staff.id) {
      return NextResponse.json({ error: "Not authorized" }, { status: 403 });
    }

    // Only allow deletion if pending
    if (existingRequest.status !== "PENDING") {
      return NextResponse.json(
        { error: "Can only delete pending requests" },
        { status: 400 }
      );
    }

    // Delete request
    await prisma.leaveRequest.delete({
      where: { id },
    });

    // Broadcast the delete to realtime channel
    await supabaseServer
      .channel(`leave-requests:hospital-${userContext.hospitalId}`)
      .send({
        type: "broadcast",
        event: "delete",
        payload: { id },
      });

    return NextResponse.json({ message: "Leave request deleted" });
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
