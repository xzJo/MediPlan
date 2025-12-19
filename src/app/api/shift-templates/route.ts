import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { ShiftTemplateCreateSchema } from "./schema";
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

async function canViewDepartmentTemplates(
  userContext: UserContext,
  departmentId: string
): Promise<boolean> {
  const { role, staff } = userContext;

  // console.log("[ShiftTemplates][canView] Input:", {
  //   role,
  //   staffDepartmentId: staff?.departmentId,
  //   departmentId,
  // });

  if (role === AppRole.admin) {
    // console.log("[ShiftTemplates][canView] Allow: admin");
    return true;
  }

  if (
    role === AppRole.scheduler &&
    staff?.role === JobRole.SCHEDULER &&
    staff.departmentId === departmentId
  ) {
    // console.log("[ShiftTemplates][canView] Allow: scheduler for department");
    return true;
  }

  if (staff?.departmentId === departmentId) {
    // console.log("[ShiftTemplates][canView] Allow: staff in department");
    return true;
  }

  // console.log("[ShiftTemplates][canView] Deny");
  return false;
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

export async function GET(req: NextRequest) {
  try {
    const role = await getUserRole();

    if (!role) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (role !== "scheduler") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // console.log("[ShiftTemplates][GET] Incoming:", req.url);

    const userContext = await getUserContext();
    // console.log("[ShiftTemplates][GET] userContext:", {
    //   userId: userContext.userId,
    //   hospitalId: userContext.hospitalId,
    //   role: userContext.role,
    //   staffId: userContext.staff?.id,
    //   staffRole: userContext.staff?.role,
    //   staffDepartmentId: userContext.staff?.departmentId,
    // });

    const { searchParams } = new URL(req.url);

    const departmentId = searchParams.get("departmentId");
    // console.log("[ShiftTemplates][GET] departmentId param:", departmentId);

    if (!departmentId) {
      console.warn("[ShiftTemplates][GET] Missing departmentId param");
      return NextResponse.json(
        { error: "departmentId is required" },
        { status: 400 }
      );
    }

    const hasAccess = await canViewDepartmentTemplates(
      userContext,
      departmentId
    );
    // console.log("[ShiftTemplates][GET] hasAccess:", hasAccess);

    if (!hasAccess) {
      // console.warn(
      //   "[ShiftTemplates][GET] Access denied for user to department",
      //   {
      //     userId: userContext.userId,
      //     departmentId,
      //   }
      // );
      return NextResponse.json(
        { error: "Not authorized for this department" },
        { status: 403 }
      );
    }

    const q = searchParams.get("q") || "";
    const page = parseInt(searchParams.get("page") || "1", 10);
    const pageSize = parseInt(searchParams.get("pageSize") || "10", 10);
    const offset = (page - 1) * pageSize;

    const where: Record<string, unknown> = {
      hospitalId: userContext.hospitalId,
      departmentId,
    };

    if (q) {
      where.code = { contains: q, mode: "insensitive" };
    }

    const total = await prisma.shiftTemplate.count({ where });

    const templates = await prisma.shiftTemplate.findMany({
      where,
      include: {
        department: { select: { name: true } },
      },
      orderBy: { code: "asc" },
      skip: offset,
      take: pageSize,
    });

    return NextResponse.json({
      templates,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (error: unknown) {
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
    const role = await getUserRole();

    if (!role) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (role !== "scheduler") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const userContext = await getUserContext();

    const body = await req.json();
    const validationResult = ShiftTemplateCreateSchema.safeParse(body);

    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: validationResult.error.issues,
        },
        { status: 400 }
      );
    }

    const { departmentId, ...templateData } = validationResult.data;

    // Validate access to department
    const hasAccess = await validateSchedulerAccess(userContext, departmentId);
    if (!hasAccess) {
      return NextResponse.json(
        { error: "Not authorized for this department" },
        { status: 403 }
      );
    }

    // Check uniqueness
    const existing = await prisma.shiftTemplate.findUnique({
      where: {
        hospitalId_departmentId_code: {
          hospitalId: userContext.hospitalId,
          departmentId,
          code: templateData.code,
        },
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: "Template with this code already exists in the department" },
        { status: 409 }
      );
    }

    // Create template
    const template = await prisma.shiftTemplate.create({
      data: {
        ...templateData,
        hospitalId: userContext.hospitalId,
        departmentId,
      },
      include: {
        department: { select: { name: true } },
      },
    });

    // Log operation
    // logOperation(
    //   "CREATE",
    //   userContext.userId,
    //   userContext.hospitalId,
    //   departmentId,
    //   "shift_template",
    //   template.id,
    //   null,
    //   template
    // );

    return NextResponse.json({ template }, { status: 201 });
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
