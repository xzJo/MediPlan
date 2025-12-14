// app/api/shift-demands/bulk-upsert/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { ShiftDemandBulkUpsertSchema } from "../schema";
import { AppRole, JobRole } from "@/generated/prisma";
import type { ShiftDemand, Prisma } from "@/generated/prisma";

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

type UpsertOp = {
  type: "upsert";
  data: {
    hospitalId: string;
    departmentId: string;
    date: Date;
    templateId: string;
    required: number;
  };
};

type UpdateManyOp = {
  type: "updateMany";
  where: Prisma.ShiftDemandWhereInput; // <- precise Prisma where input
  data: Prisma.ShiftDemandUpdateManyMutationInput;
};

type Operation = UpsertOp | UpdateManyOp;

export async function POST(req: NextRequest) {
  try {
    const userContext = await getUserContext();

    // Only schedulers can bulk upsert demands
    if (userContext.role !== AppRole.scheduler) {
      return NextResponse.json(
        { error: "Unauthorized: scheduler role required" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const validationResult = ShiftDemandBulkUpsertSchema.safeParse(body);

    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: validationResult.error.issues,
        },
        { status: 400 }
      );
    }

    const { departmentId, items, mode } = validationResult.data;

    // Validate access to department
    const hasAccess = await validateSchedulerAccess(userContext, departmentId);
    if (!hasAccess) {
      return NextResponse.json(
        { error: "Not authorized for this department" },
        { status: 403 }
      );
    }

    // Get all template codes from items
    const templateCodes = [...new Set(items.map((item) => item.templateId))];

    // Validate all templates exist in department
    const templates = await prisma.shiftTemplate.findMany({
      where: {
        hospitalId: userContext.hospitalId,
        departmentId,
        code: { in: templateCodes },
      },
    });

    if (templates.length !== templateCodes.length) {
      const foundCodes = templates.map((t) => t.code);
      const missingCodes = templateCodes.filter(
        (code) => !foundCodes.includes(code)
      );
      return NextResponse.json(
        {
          error: `Templates not found in department: ${missingCodes.join(
            ", "
          )}`,
        },
        { status: 400 }
      );
    }

    // Create template map for easy lookup
    const templateMap = new Map(templates.map((t) => [t.code, t.id]));

    // Process items
    const results: Array<ShiftDemand & { template: { code: string } }> = [];
    const operations: Operation[] = [];

    if (mode === "merge") {
      // Merge mode: upsert non-zeros, leave existing unchanged
      for (const item of items) {
        if (item.required > 0) {
          const templateId = templateMap.get(item.templateId)!;
          const date = new Date(item.date + "T00:00:00.000Z");

          operations.push({
            type: "upsert",
            data: {
              hospitalId: userContext.hospitalId,
              departmentId,
              date,
              templateId,
              required: item.required,
            },
          });
        }
      }
    } else if (mode === "replace") {
      // Replace mode: set not-specified to 0 within date range for each template
      const dateRange = items.map(
        (item) => new Date(item.date + "T00:00:00.000Z")
      );
      const minDate = new Date(Math.min(...dateRange.map((d) => d.getTime())));
      const maxDate = new Date(Math.max(...dateRange.map((d) => d.getTime())));

      // First, set all demands to 0 for the date range and templates
      for (const template of templates) {
        operations.push({
          type: "updateMany",
          where: {
            hospitalId: userContext.hospitalId,
            departmentId,
            templateId: template.id,
            date: {
              gte: minDate,
              lte: maxDate,
            },
          },
          data: { required: 0 },
        });
      }

      // Then upsert the specified values
      for (const item of items) {
        const templateId = templateMap.get(item.templateId)!;
        const date = new Date(item.date + "T00:00:00.000Z");

        operations.push({
          type: "upsert",
          data: {
            hospitalId: userContext.hospitalId,
            departmentId,
            date,
            templateId,
            required: item.required,
          },
        });
      }
    }

    // Execute operations in transaction
    await prisma.$transaction(async (tx) => {
      for (const op of operations) {
        if (op.type === "upsert") {
          const result = await tx.shiftDemand.upsert({
            where: {
              hospitalId_departmentId_date_templateId: {
                hospitalId: userContext.hospitalId,
                departmentId,
                date: op.data.date,
                templateId: op.data.templateId,
              },
            },
            update: { required: op.data.required },
            create: op.data,
            include: {
              template: { select: { code: true } },
            },
          });
          results.push(result);
        } else if (op.type === "updateMany") {
          await tx.shiftDemand.updateMany({
            where: op.where,
            data: op.data,
          });
        }
      }
    });

    // Log operation
    // logOperation(
    //   "BULK_UPSERT",
    //   userContext.userId,
    //   userContext.hospitalId,
    //   departmentId,
    //   "shift_demand",
    //   `bulk-${Date.now()}`,
    //   null,
    //   { mode, itemsCount: items.length, operationsCount: operations.length }
    // );

    return NextResponse.json({
      message: `Bulk upsert completed with ${mode} mode`,
      processed: results.length,
      demands: results,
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
