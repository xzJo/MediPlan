// app/api/schedule/leave-requests/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { AppRole, JobRole } from "@/generated/prisma";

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

export async function GET(req: NextRequest) {
  try {
    const userContext = await getUserContext();

    if (!userContext.staff) {
      return NextResponse.json(
        { error: "Staff profile required" },
        { status: 403 }
      );
    }

    if (userContext.role !== "scheduler") {
      return NextResponse.json(
        { error: "Not authorized to view approvals" },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const cursor = searchParams.get("cursor");
    const limit = Math.min(parseInt(searchParams.get("limit") || "20"), 100);

    const statusParam = searchParams.get("status"); // "PENDING" | "APPROVED" | "REJECTED" | "CANCELED" | "all" | null
    const departmentId = searchParams.get("departmentId"); // optional, if you ever wire it

    const where: Record<string, unknown> = {
      hospitalId: userContext.hospitalId,
    };

    // If status is supplied and != "all", filter by it.
    if (statusParam && statusParam !== "all") {
      where.status = statusParam;
    }

    const filterDepartmentId =
      departmentId && departmentId !== "all"
        ? departmentId
        : userContext.staff!.departmentId;
    where.staff = {
      is: {
        departmentId: filterDepartmentId,
      },
    };

    if (cursor) {
      where.id = { gt: cursor };
    }

    const requests = await prisma.leaveRequest.findMany({
      where,
      orderBy: { id: "asc" },
      take: limit + 1,
      include: {
        staff: {
          select: {
            name: true,
            email: true,
            department: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    });

    const hasNextPage = requests.length > limit;
    const data = hasNextPage ? requests.slice(0, -1) : requests;
    const nextCursor = hasNextPage ? data[data.length - 1].id : null;

    return NextResponse.json({
      requests: data,
      nextCursor,
      hasNextPage,
    });
  } catch (error) {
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
