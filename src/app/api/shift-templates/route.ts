import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { AppRole, JobRole, Prisma } from "@/generated/prisma";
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

export async function GET(req: NextRequest) {
  try {
    const role = await getUserRole();

    if (!role) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (role !== "scheduler") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const userContext = await getUserContext();
    const { searchParams } = new URL(req.url);

    const departmentId = searchParams.get("departmentId");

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

    if (!hasAccess) {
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
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll(cookiesToSet) {
            try {
              cookiesToSet.forEach(({ name, value, options }) =>
                cookieStore.set(name, value, options)
              );
            } catch {}
          },
        },
      }
    );

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { departmentId, code, startMinute, endMinute, isNight } = body;

    if (!departmentId || !code) {
      return NextResponse.json({ error: "Missing fields" }, { status: 400 });
    }

    const profile = await prisma.profile.findUnique({
      where: { id: user.id },
      select: { role: true, hospitalId: true },
    });

    if (!profile?.hospitalId || profile.role !== "scheduler") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    try {
      const template = await prisma.shiftTemplate.create({
        data: {
          hospitalId: profile.hospitalId,
          departmentId,
          code,
          startMinute,
          endMinute,
          isNight,
        },
      });

      return NextResponse.json(template, { status: 201 });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002"
      ) {
        return NextResponse.json(
          {
            error:
              "A shift template with this code already exists in this department.",
          },
          { status: 409 }
        );
      }
      throw e; // Re-throw other errors
    }
  } catch (error) {
    console.error("Create Template Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
