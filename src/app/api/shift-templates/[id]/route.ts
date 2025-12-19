import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { ShiftTemplateUpdateSchema } from "../schema";
import { AppRole, JobRole } from "@/generated/prisma";
import { PrismaClientKnownRequestError } from "@prisma/client/runtime/library";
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

function isPrismaKnownError(e: unknown): e is PrismaClientKnownRequestError {
  return !!e && typeof e === "object" && "code" in e;
}

// function logOperation(
//   operation: string,
//   userId: string,
//   hospitalId: string,
//   departmentId: string,
//   entity: string,
//   entityId: string,
//   before?: unknown | null,
//   after?: unknown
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

function sanitizePatchBody(
  body: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body ?? {})) {
    if (v === "" || v === null || v === undefined) continue; // drop empties
    out[k] = typeof v === "string" && k === "code" ? v.trim() : v;
  }
  return out;
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const userContext = await getUserContext();

    const { id } = await ctx.params;
    const body = await req.json();
    const sanitizedBody = sanitizePatchBody(body);
    const validationResult = ShiftTemplateUpdateSchema.safeParse(sanitizedBody);

    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: validationResult.error.issues,
        },
        { status: 400 }
      );
    }

    // Get existing template
    const existingTemplate = await prisma.shiftTemplate.findUnique({
      where: { id },
      include: { department: { select: { name: true } } },
    });

    if (!existingTemplate) {
      return NextResponse.json(
        { error: "Template not found" },
        { status: 404 }
      );
    }

    // Check if template belongs to user's hospital
    if (existingTemplate.hospitalId !== userContext.hospitalId) {
      return NextResponse.json(
        { error: "Template not found" },
        { status: 404 }
      );
    }

    // Validate access to department
    const hasAccess = await validateSchedulerAccess(
      userContext,
      existingTemplate.departmentId
    );
    if (!hasAccess) {
      return NextResponse.json(
        { error: "Not authorized for this department" },
        { status: 403 }
      );
    }

    const updateData = validationResult.data;

    // Compute effective data for validation
    const effectiveData = {
      ...existingTemplate,
      ...updateData,
    };

    // Validate effective times
    if (
      !effectiveData.isNight &&
      effectiveData.endMinute <= effectiveData.startMinute
    ) {
      return NextResponse.json(
        { error: "For non-night shifts, end time must be after start time" },
        { status: 400 }
      );
    }

    // Check uniqueness if code is being updated
    if (updateData.code && updateData.code !== existingTemplate.code) {
      const existing = await prisma.shiftTemplate.findUnique({
        where: {
          hospitalId_departmentId_code: {
            hospitalId: userContext.hospitalId,
            departmentId: existingTemplate.departmentId,
            code: updateData.code,
          },
        },
      });

      if (existing) {
        return NextResponse.json(
          { error: "Template with this code already exists in the department" },
          { status: 409 }
        );
      }
    }

    // Update template
    try {
      const updatedTemplate = await prisma.shiftTemplate.update({
        where: { id },
        data: updateData,
        include: {
          department: { select: { name: true } },
        },
      });

      // Log operation
      // logOperation(
      //   "UPDATE",
      //   userContext.userId,
      //   userContext.hospitalId,
      //   existingTemplate.departmentId,
      //   "shift_template",
      //   id,
      //   existingTemplate,
      //   updatedTemplate
      // );

      return NextResponse.json({ template: updatedTemplate });
    } catch (e: unknown) {
      if (isPrismaKnownError(e) && e.code === "P2002") {
        return NextResponse.json(
          { error: "Template with this code already exists in the department" },
          { status: 409 }
        );
      }
      throw e;
    }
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
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const userContext = await getUserContext();

    const { id } = await ctx.params;
    const { searchParams } = new URL(req.url);
    const cascadeDemands = searchParams.get("cascadeDemands") === "true";
    const cascadeAll = searchParams.get("cascadeAll") === "true";

    // Get existing template and dependent counts
    const [existingTemplate, demandCount, assignmentCount, unavailCount] =
      await Promise.all([
        prisma.shiftTemplate.findUnique({
          where: { id },
          include: {
            department: { select: { name: true } },
          },
        }),
        prisma.shiftDemand.count({ where: { templateId: id } }),
        prisma.assignment.count({ where: { templateId: id } }),
        prisma.unavailability.count({ where: { templateId: id } }),
      ]);

    if (!existingTemplate) {
      return NextResponse.json(
        { error: "Template not found" },
        { status: 404 }
      );
    }

    // Check if template belongs to user's hospital
    if (existingTemplate.hospitalId !== userContext.hospitalId) {
      return NextResponse.json(
        { error: "Template not found" },
        { status: 404 }
      );
    }

    // Validate access to department
    const hasAccess = await validateSchedulerAccess(
      userContext,
      existingTemplate.departmentId
    );
    if (!hasAccess) {
      return NextResponse.json(
        { error: "Not authorized for this department" },
        { status: 403 }
      );
    }

    // Check for dependent records if not cascading
    if (
      !cascadeDemands &&
      !cascadeAll &&
      demandCount + assignmentCount + unavailCount > 0
    ) {
      return NextResponse.json(
        {
          error: "Template has dependent records",
          demands: demandCount,
          assignments: assignmentCount,
          unavailabilities: unavailCount,
        },
        { status: 409 }
      );
    }

    // If cascade requested but not cascadeAll, check if assignments/unavailabilities exist
    if (cascadeDemands && !cascadeAll && assignmentCount + unavailCount > 0) {
      return NextResponse.json(
        {
          error:
            "Template has assignments and unavailabilities that would be affected",
          demands: demandCount,
          assignments: assignmentCount,
          unavailabilities: unavailCount,
          message: "Use ?cascadeAll=true to delete all dependent records",
        },
        { status: 409 }
      );
    }

    // Delete template and related records based on cascade options
    try {
      if (cascadeAll) {
        // Delete all dependent records in safe order
        await prisma.$transaction(async (tx) => {
          await tx.shiftDemand.deleteMany({ where: { templateId: id } });
          await tx.assignment.deleteMany({ where: { templateId: id } });
          await tx.unavailability.deleteMany({ where: { templateId: id } });
          await tx.shiftTemplate.delete({ where: { id } });
        });
      } else if (cascadeDemands) {
        // Delete only demands and template
        await prisma.$transaction(async (tx) => {
          await tx.shiftDemand.deleteMany({ where: { templateId: id } });
          await tx.shiftTemplate.delete({ where: { id } });
        });
      } else {
        // Just delete template (should not have dependents at this point)
        await prisma.shiftTemplate.delete({ where: { id } });
      }
    } catch (e: unknown) {
      if (isPrismaKnownError(e) && e.code === "P2003") {
        return NextResponse.json(
          { error: "Cannot delete template due to existing references" },
          { status: 409 }
        );
      }
      throw e;
    }

    // Log operation
    // logOperation(
    //   "DELETE",
    //   userContext.userId,
    //   userContext.hospitalId,
    //   existingTemplate.departmentId,
    //   "shift_template",
    //   id,
    //   existingTemplate,
    //   undefined
    // );

    return NextResponse.json({
      message: cascadeAll
        ? "Template and all related records deleted successfully"
        : cascadeDemands
        ? "Template and related demands deleted successfully"
        : "Template deleted successfully",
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

export async function PUT(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return PATCH(req, ctx);
}
