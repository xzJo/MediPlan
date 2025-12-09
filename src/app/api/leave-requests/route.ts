// api/leave-requests/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import {
  CreateFullDaySchema,
  CreatePartialSchema,
} from "@/lib/schemas/leaveRequests";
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
  excludeId?: string
): Promise<boolean> {
  const where: Record<string, unknown> = {
    staffId,
    status: { in: ["PENDING", "APPROVED"] },
  };

  if (excludeId) {
    where.id = { not: excludeId };
  }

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

export async function GET(req: NextRequest) {
  try {
    const userContext = await getUserContext();

    if (!userContext.staff) {
      return NextResponse.json(
        { error: "Staff profile required" },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const cursor = searchParams.get("cursor");
    const limit = Math.min(parseInt(searchParams.get("limit") || "20"), 100);

    // NEW: scope + status filters
    const scope = searchParams.get("scope") ?? "self"; // "self" | "hospital"
    const statusParam = searchParams.get("status"); // e.g. "APPROVED" or "PENDING,APPROVED"

    const where: Record<string, unknown> = {
      hospitalId: userContext.hospitalId,
    };

    // If scope=self (default), only show the current staff's leave
    if (scope === "self") {
      where.staffId = userContext.staff.id;
    }

    // Only allow hospital-wide view for non-STAFF roles (e.g. SCHEDULER/ADMIN etc.)
    if (scope === "hospital" && userContext.role === AppRole.staff) {
      return NextResponse.json(
        { error: "Forbidden: hospital scope requires elevated role" },
        { status: 403 }
      );
    }

    // Optional filtering by status (one or more, comma-separated)
    if (statusParam) {
      const statuses = statusParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      if (statuses.length > 0) {
        where.status = { in: statuses };
      }
    }

    if (cursor) {
      // keep cursor behaviour
      where.id = { ...(where.id as object), gt: cursor };
    }

    const requests = await prisma.leaveRequest.findMany({
      where,
      orderBy: { id: "asc" },
      take: limit + 1, // +1 to check if there are more
      include: {
        staff: { select: { name: true, email: true } },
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

    if (!userContext.staff) {
      return NextResponse.json(
        { error: "Staff profile required" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { kind } = body;

    let validationResult;
    if (kind === "FULL_DAY") {
      validationResult = CreateFullDaySchema.safeParse(body);
    } else if (kind === "PARTIAL") {
      validationResult = CreatePartialSchema.safeParse(body);
    } else {
      return NextResponse.json({ error: "Invalid kind" }, { status: 400 });
    }

    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: validationResult.error.issues,
        },
        { status: 400 }
      );
    }

    const data = validationResult.data;
    const startDate = new Date(data.startDate);
    const endDate = data.endDate ? new Date(data.endDate) : null;

    // Date constraints: future/today
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (startDate < today) {
      return NextResponse.json(
        { error: "Start date must be today or in the future" },
        { status: 400 }
      );
    }

    // Template validity for partial
    if (kind === "PARTIAL") {
      const templateId = body.templateId;
      if (!templateId) {
        return NextResponse.json(
          { error: "templateId required for partial leave" },
          { status: 400 }
        );
      }

      const template = await prisma.shiftTemplate.findUnique({
        where: { id: templateId },
        select: { id: true, hospitalId: true },
      });

      if (!template || template.hospitalId !== userContext.hospitalId) {
        return NextResponse.json(
          { error: "Invalid template" },
          { status: 400 }
        );
      }
    }

    // Check overlaps
    const hasOverlap = await checkOverlaps(
      userContext.staff.id,
      startDate,
      endDate
    );

    if (hasOverlap) {
      return NextResponse.json(
        { error: "Overlapping leave request exists" },
        { status: 409 }
      );
    }

    // Create request
    const leaveRequest = await prisma.leaveRequest.create({
      data: {
        hospitalId: userContext.hospitalId,
        staffId: userContext.staff.id,
        kind: data.kind,
        startDate,
        endDate,
        reason: data.reason,
      },
      include: {
        staff: { select: { name: true, email: true } },
      },
    });

    // Broadcast the insert to realtime channel
    await supabaseServer
      .channel(`leave-requests:hospital-${userContext.hospitalId}`)
      .send({
        type: "broadcast",
        event: "insert",
        payload: { leaveRequest },
      });

    return NextResponse.json({ request: leaveRequest }, { status: 201 });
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
