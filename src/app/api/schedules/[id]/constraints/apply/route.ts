// app/api/schedules/[id]/constraints/apply/route.ts
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import Redis from "ioredis";
import { prisma } from "@/server/prisma";

// ---- Types ----
interface RouteParams {
  id: string;
}

interface WorkerPayload {
  jobId: string;
  type: "APPLY_CONSTRAINTS";
  scheduleId: string;
  createdAt: string;
  payload: {
    scheduleId: string;
    constraintIds: string[];
    triggeredByUserId: string;
  };
}

async function getCurrentUserContext() {
  const raw = await cookies();
  const store = raw as unknown as {
    get: (name: string) => { value?: string } | undefined;
    set?: (name: string, value: string, options?: CookieOptions) => void;
    getAll?: () => Array<{ name: string; value: string }>;
  };

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get: (n) => store.get(n)?.value,
        set: (n, v, o) => store.set?.(n, v, o),
        remove: (n, o) => store.set?.(n, "", { ...o, maxAge: 0 }),
      },
    }
  );

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { user: null, hospitalId: null as string | null };
  }

  let hospitalId: string | null = null;

  try {
    const profile = await prisma.profile.findUnique({
      where: { id: user.id },
      select: { hospitalId: true },
    });

    hospitalId = profile?.hospitalId ?? null;
  } catch (dbErr) {
    console.error("getCurrentUserContext: db error", dbErr);
  }

  return { user, hospitalId };
}

// ---- Redis Setup ----
const REDIS_URL = process.env.REDIS_URL ?? undefined;
if (!REDIS_URL) {
  console.log("REDIS_URL" + REDIS_URL);
  console.warn("REDIS_URL is not set — enqueue will fail if used at runtime.");
}

// Only create a Redis client when we have a URL; otherwise keep null and handle later.
const redis: Redis | null = REDIS_URL ? new Redis(REDIS_URL) : null;

export async function POST(
  req: NextRequest,
  context: { params: RouteParams } | { params: Promise<RouteParams> }
) {
  // Safely await params whether it's sync or async
  const rawParams =
    "then" in context.params ? await context.params : context.params;
  const scheduleId = rawParams.id;

  // 1) Get current user + hospitalId
  const { user, hospitalId } = await getCurrentUserContext();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // 2) Load schedule and make sure it belongs to this hospital
  const schedule = await prisma.schedule.findUnique({
    where: { id: scheduleId },
    select: { hospitalId: true, departmentId: true },
  });

  if (!schedule) {
    return NextResponse.json({ error: "Schedule not found" }, { status: 404 });
  }

  if (!hospitalId || schedule.hospitalId !== hospitalId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // 3) Parse and validate request body
  let body: { constraintIds?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { constraintIds } = body;
  if (!Array.isArray(constraintIds) || constraintIds.length === 0) {
    return NextResponse.json(
      { error: "constraintIds must be a non-empty array of strings" },
      { status: 400 }
    );
  }

  if (!constraintIds.every((id) => typeof id === "string")) {
    return NextResponse.json(
      { error: "All constraintIds must be strings" },
      { status: 400 }
    );
  }

  // 4) Validate constraints: all must belong to this schedule and be VERIFIED
  const constraints = await prisma.dynamicConstraint.findMany({
    where: {
      id: { in: constraintIds },
      scheduleId,
      status: "VERIFIED",
    },
    select: { id: true },
  });

  if (constraints.length !== constraintIds.length) {
    return NextResponse.json(
      {
        error:
          "Some constraints not found, not VERIFIED, or do not belong to this schedule",
      },
      { status: 400 }
    );
  }

  // 5) Build payload to store in the job row
  const jobPayload = {
    scheduleId,
    constraintIds,
    triggeredByUserId: user.id,
  };

  try {
    // 6a) Create job row in DB (QUEUED)
    const job = await prisma.job.create({
      data: {
        scheduleId,
        type: "APPLY_CONSTRAINTS",
        status: "QUEUED",
        payload: jobPayload,
      },
    });

    // 6b) Build typed worker payload
    const workerPayload: WorkerPayload = {
      jobId: job.id,
      type: "APPLY_CONSTRAINTS",
      scheduleId,
      createdAt:
        typeof job.createdAt?.toISOString === "function"
          ? job.createdAt.toISOString()
          : new Date().toISOString(),
      payload: {
        scheduleId,
        constraintIds,
        triggeredByUserId: user.id,
      },
    };

    // 6c) Ensure Redis is available before attempting to enqueue
    if (!redis) {
      await prisma.job.update({
        where: { id: job.id },
        data: {
          status: "FAILED",
          error: "REDIS_URL not configured - cannot enqueue job",
          finishedAt: new Date(),
        },
      });

      return NextResponse.json(
        {
          success: false,
          error: "REDIS_URL not configured - cannot enqueue job",
        },
        { status: 500 }
      );
    }

    // 6d) Push payload to Redis queue
    const queueKey = process.env.REDIS_QUEUE ?? "schedule_jobs";
    await redis.lpush(queueKey, JSON.stringify(workerPayload));

    // 6e) Return success
    return NextResponse.json(
      { status: "queued", jobId: job.id },
      { status: 202 }
    );
  } catch (error: unknown) {
    console.error("Failed to enqueue apply constraints job:", error);

    // Best-effort: mark the latest APPLY_CONSTRAINTS job as FAILED
    try {
      const maybeJob = await prisma.job.findFirst({
        where: { scheduleId, type: "APPLY_CONSTRAINTS" },
        orderBy: { createdAt: "desc" },
      });

      if (maybeJob) {
        await prisma.job.update({
          where: { id: maybeJob.id },
          data: {
            status: "FAILED",
            error:
              error instanceof Error
                ? error.message
                : "Unknown error enqueuing apply constraints job",
            finishedAt: new Date(),
          },
        });
      }
    } catch (updateErr: unknown) {
      console.error(
        "Failed to mark apply constraints job as failed:",
        updateErr
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: "Failed to enqueue apply constraints job",
      },
      { status: 500 }
    );
  }
}
