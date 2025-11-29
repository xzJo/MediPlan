import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { AppRole } from "@/generated/prisma";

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
  staff: { id: string; role: string; departmentId: string | null } | null;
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

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: scheduleId } = await params;

  try {
    // 1) Get current user context
    const userContext = await getUserContext();

    // 2) Validate user has scheduler role
    if (userContext.role !== AppRole.scheduler) {
      return NextResponse.json(
        { error: "Unauthorized: scheduler role required" },
        { status: 403 }
      );
    }

    // 3) Fetch schedule and latest version
    const schedule = await prisma.schedule.findUnique({
      where: { id: scheduleId },
      select: {
        id: true,
        hospitalId: true,
        departmentId: true,
        status: true,
        locked: true,
      },
    });

    if (!schedule) {
      return NextResponse.json(
        { error: "Schedule not found" },
        { status: 404 }
      );
    }

    // 4) Check hospital access
    if (schedule.hospitalId !== userContext.hospitalId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // 5) Check if schedule can be published (must be in DRAFT state)
    if (schedule.status !== "DRAFT") {
      return NextResponse.json(
        { error: "Invalid state: schedule must be in DRAFT status to publish" },
        { status: 400 }
      );
    }

    // 6) Get latest version
    const latestVersion = await prisma.scheduleVersion.findFirst({
      where: { scheduleId },
      orderBy: { createdAt: "desc" },
    });

    if (!latestVersion) {
      return NextResponse.json(
        { error: "No versions found to publish" },
        { status: 400 }
      );
    }

    // 7) Execute transaction
    const result = await prisma.$transaction(async (tx) => {
      // Update schedule status to POSTED and lock it
      await tx.schedule.update({
        where: { id: scheduleId },
        data: { status: "POSTED", locked: true },
      });

      // Set isPublished=true for latest version, false for others
      await tx.scheduleVersion.updateMany({
        where: { scheduleId },
        data: { isPublished: false },
      });

      await tx.scheduleVersion.update({
        where: { id: latestVersion.id },
        data: { isPublished: true },
      });

      // Lock assignments for the published version
      await tx.assignment.updateMany({
        where: { scheduleVersionId: latestVersion.id },
        data: { locked: true },
      });

      return latestVersion.id;
    });

    // 8) Return success response
    return NextResponse.json({
      scheduleId,
      status: "POSTED",
      publishedVersionId: result,
    });
  } catch (error: unknown) {
    console.error("Publish schedule error:", error);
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
