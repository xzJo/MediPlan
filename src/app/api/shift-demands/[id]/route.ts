// app/api/shift-demands/[id]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { ShiftDemandUpdateSchema } from "../schema";
import { AppRole, JobRole } from "@/generated/prisma";
import { z } from "zod";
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

async function validateSchedulerAccess(
  userContext: UserContext,
  departmentId: string
): Promise<boolean> {
  const { role, staff } = userContext;

  if (role === AppRole.admin) return true;

  if (
    role === AppRole.scheduler &&
    staff?.role === JobRole.SCHEDULER &&
    staff.departmentId === departmentId
  ) {
    return true;
  }

  return false;
}

// function logOperation(
//   operation: string,
//   userId: string,
//   hospitalId: string,
//   departmentId: string,
//   entity: string,
//   entityId: string,
//   before?: Record<string, unknown> | null,
//   after?: Record<string, unknown>
// ) {
//   console.log(
//     JSON.stringify({
//       timestamp: new Date().toISOString(),
//       operation,
//       userId,
//       hospitalId,
//       departmentId,
//       entity,
//       entityId,
//       before,
//       after,
//     })
//   );
// }

const UpdateDemandSchema = z.object({
  required: z.coerce.number().int().min(0).max(99),
});

/**
 * NOTE: params is declared as non-optional Promise<{ id: string }>
 * (matches Next's generated types which expect Promise<any>).
 * We `await params` at runtime and guard that id exists.
 */
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const resolved = await params;
    const id = (resolved?.id ?? "") as string;
    if (!id) {
      return NextResponse.json({ error: "Missing id" }, { status: 400 });
    }

    const userContext = await getUserContext();

    const body = await req.json();
    const parse = UpdateDemandSchema.safeParse(body);
    if (!parse.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parse.error.issues },
        { status: 400 }
      );
    }

    // Load demand + guard rails (must be in same hospital)
    const demand = await prisma.shiftDemand.findUnique({
      where: { id },
      include: { template: true },
    });
    if (!demand)
      return NextResponse.json({ error: "Demand not found" }, { status: 404 });
    if (demand.hospitalId !== userContext.hospitalId)
      return NextResponse.json({ error: "Demand not found" }, { status: 404 });

    // Check department access
    const can = await validateSchedulerAccess(userContext, demand.departmentId);
    if (!can)
      return NextResponse.json(
        { error: "Not authorized for this department" },
        { status: 403 }
      );

    const updated = await prisma.shiftDemand.update({
      where: { id },
      data: {
        required: parse.data.required,
        updatedAt: new Date(),
      },
      include: { template: { select: { code: true } } },
    });

    // Optionally log (before/after). You can fill `before` if needed.
    // logOperation(
    //   "PUT",
    //   userContext.userId,
    //   userContext.hospitalId,
    //   demand.departmentId,
    //   "shift_demand",
    //   id,
    //   demand,
    //   updated
    // );

    return NextResponse.json({ demand: updated });
  } catch (error: unknown) {
    const err = error as Error;
    if (err.message === "notAuthenticated")
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    if (err.message === "hospitalNotFound")
      return NextResponse.json(
        { error: "Hospital not found" },
        { status: 404 }
      );
    console.error(error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const resolved = await params;
    const id = (resolved?.id ?? "") as string;
    if (!id) {
      return NextResponse.json({ error: "Missing id" }, { status: 400 });
    }

    const userContext = await getUserContext();

    const body = await req.json();
    const validationResult = ShiftDemandUpdateSchema.safeParse(body);

    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: validationResult.error.issues,
        },
        { status: 400 }
      );
    }

    // Get existing demand
    const existingDemand = await prisma.shiftDemand.findUnique({
      where: { id },
      include: {
        template: { select: { code: true } },
      },
    });

    if (!existingDemand) {
      return NextResponse.json({ error: "Demand not found" }, { status: 404 });
    }

    // Check if demand belongs to user's hospital
    if (existingDemand.hospitalId !== userContext.hospitalId) {
      return NextResponse.json({ error: "Demand not found" }, { status: 404 });
    }

    // Validate access to department
    const hasAccess = await validateSchedulerAccess(
      userContext,
      existingDemand.departmentId
    );
    if (!hasAccess) {
      return NextResponse.json(
        { error: "Not authorized for this department" },
        { status: 403 }
      );
    }

    const updateData = validationResult.data;

    // Update demand
    const updatedDemand = await prisma.shiftDemand.update({
      where: { id },
      data: {
        ...updateData,
        updatedAt: new Date(),
      },
      include: {
        template: { select: { code: true } },
      },
    });

    // Log operation
    // logOperation(
    //   "UPDATE",
    //   userContext.userId,
    //   userContext.hospitalId,
    //   existingDemand.departmentId,
    //   "shift_demand",
    //   id,
    //   existingDemand,
    //   updatedDemand
    // );

    return NextResponse.json({ demand: updatedDemand });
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
  { params }: { params: Promise<{ id: string }> }
) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const resolved = await params;
    const id = (resolved?.id ?? "") as string;
    if (!id) {
      return NextResponse.json({ error: "Missing id" }, { status: 400 });
    }

    const userContext = await getUserContext();

    // Only schedulers can delete demands
    if (userContext.role !== AppRole.scheduler) {
      return NextResponse.json(
        { error: "Unauthorized: scheduler role required" },
        { status: 403 }
      );
    }

    // Get existing demand
    const existingDemand = await prisma.shiftDemand.findUnique({
      where: { id },
      include: {
        template: { select: { code: true } },
      },
    });

    if (!existingDemand) {
      return NextResponse.json({ error: "Demand not found" }, { status: 404 });
    }

    // Check if demand belongs to user's hospital
    if (existingDemand.hospitalId !== userContext.hospitalId) {
      return NextResponse.json({ error: "Demand not found" }, { status: 404 });
    }

    // Validate access to department
    const hasAccess = await validateSchedulerAccess(
      userContext,
      existingDemand.departmentId
    );
    if (!hasAccess) {
      return NextResponse.json(
        { error: "Not authorized for this department" },
        { status: 403 }
      );
    }

    // Delete demand
    await prisma.shiftDemand.delete({
      where: { id },
    });

    // Log operation
    // logOperation(
    //   "DELETE",
    //   userContext.userId,
    //   userContext.hospitalId,
    //   existingDemand.departmentId,
    //   "shift_demand",
    //   id,
    //   existingDemand
    // );

    return NextResponse.json({
      message: "Demand deleted successfully",
    });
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
