// app/api/shift-demands/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { ShiftDemandCreateSchema } from "./schema";
import { AppRole, JobRole } from "@/generated/prisma";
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
// console.log(
//   JSON.stringify({
//     timestamp: new Date().toISOString(),
//     operation,
//     userId,
//     hospitalId,
//     departmentId,
//     entity,
//     entityId,
//     before,
//     after,
//   })
// );
// }

export async function GET(req: NextRequest) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const userContext = await getUserContext();
    const { searchParams } = new URL(req.url);

    const departmentId = searchParams.get("departmentId");
    if (!departmentId) {
      return NextResponse.json(
        { error: "departmentId is required" },
        { status: 400 }
      );
    }

    // Validate access
    const hasAccess = await validateSchedulerAccess(userContext, departmentId);
    if (!hasAccess) {
      return NextResponse.json(
        { error: "Not authorized for this department" },
        { status: 403 }
      );
    }

    const dateFrom = searchParams.get("dateFrom");
    const dateTo = searchParams.get("dateTo");
    const templateId = searchParams.get("templateId");

    // Build where clause
    const where: Record<string, unknown> = {
      hospitalId: userContext.hospitalId,
      departmentId,
    };

    const dateFilter: Record<string, Date> = {};
    if (dateFrom) {
      dateFilter.gte = new Date(dateFrom + "T00:00:00.000Z");
    }
    if (dateTo) {
      dateFilter.lte = new Date(dateTo + "T23:59:59.999Z");
    }
    if (Object.keys(dateFilter).length > 0) {
      where.date = dateFilter;
    }
    if (templateId) {
      where.templateId = templateId;
    }

    // Get demands
    const demands = await prisma.shiftDemand.findMany({
      where,
      include: {
        template: { select: { code: true } },
      },
      orderBy: [{ date: "asc" }, { template: { code: "asc" } }],
    });

    const normalized = demands.map((d) => ({
      ...d,
      date: new Date(d.date).toISOString().slice(0, 10),
    }));

    return NextResponse.json({ demands: normalized });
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

export async function POST(req: NextRequest) {
  try {
    const userContext = await getUserContext();

    // Only schedulers can create demands
    if (userContext.role !== AppRole.scheduler) {
      return NextResponse.json(
        { error: "Unauthorized: scheduler role required" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const validationResult = ShiftDemandCreateSchema.safeParse(body);

    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: validationResult.error.issues,
        },
        { status: 400 }
      );
    }

    const { departmentId, date, templateId, required } = validationResult.data;

    // Validate access to department
    const hasAccess = await validateSchedulerAccess(userContext, departmentId);
    if (!hasAccess) {
      return NextResponse.json(
        { error: "Not authorized for this department" },
        { status: 403 }
      );
    }

    /// Check if template exists by ID and belongs to the same hospital/department
    const template = await prisma.shiftTemplate.findUnique({
      where: { id: templateId },
      select: { id: true, hospitalId: true, departmentId: true },
    });

    if (
      !template ||
      template.hospitalId !== userContext.hospitalId ||
      template.departmentId !== departmentId
    ) {
      return NextResponse.json(
        { error: "Template not found in department" },
        { status: 400 }
      );
    }

    // Create demand
    const demand = await prisma.shiftDemand.upsert({
      where: {
        hospitalId_departmentId_date_templateId: {
          hospitalId: userContext.hospitalId,
          departmentId,
          date: new Date(date + "T00:00:00.000Z"),
          templateId: template.id,
        },
      },
      update: {
        required,
        updatedAt: new Date(date + "T00:00:00.000Z"),
      },
      create: {
        hospitalId: userContext.hospitalId,
        departmentId,
        date: new Date(date + "T00:00:00.000Z"),
        templateId: template.id,
        required,
      },
      include: {
        template: { select: { code: true } },
      },
    });

    // Log operation
    // logOperation(
    //   "CREATE",
    //   userContext.userId,
    //   userContext.hospitalId,
    //   departmentId,
    //   "shift_demand",
    //   demand.id,
    //   null,
    //   demand
    // );

    return NextResponse.json(
      {
        demand: {
          ...demand,
          date: new Date(demand.date).toISOString().slice(0, 10),
        },
      },
      { status: 201 }
    );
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
