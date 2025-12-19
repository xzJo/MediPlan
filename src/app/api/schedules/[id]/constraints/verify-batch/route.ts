// app/api/schedules/[id]/constraints/verify-batch/route.ts
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import Redis from "ioredis";
import { prisma } from "@/server/prisma";
import { getUserRole } from "@/lib/auth/getUserRole";

export const runtime = "nodejs";

// ---- Types ----
interface RouteParams {
  id: string;
}

interface WorkerPayload {
  jobId: string;
  type: "VERIFY_CONSTRAINTS_BATCH";
  scheduleId: string;
  createdAt: string;
  payload: {
    scheduleId: string;
    constraintIds: string[];
    triggeredByUserId: string;
  };
}

async function getCurrentUserContext() {
  // In Next 15+, cookies() can be Promise-like → await it to make TS happy
  const cookieStore = await cookies();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        // Supabase expects a *sync* getter that returns the cookie value string
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        // If later you need to write cookies from this route, you can implement:
        // set(name: string, value: string, options: CookieOptions) {
        //   cookieStore.set({ name, value, ...options });
        // },
        // remove(name: string, options: CookieOptions) {
        //   cookieStore.set({ name, value: "", ...options, maxAge: 0 });
        // },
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
  // console.log("REDIS_URL" + REDIS_URL);
  console.warn("REDIS_URL is not set — enqueue will fail if used at runtime.");
}

const redis: Redis | null = REDIS_URL ? new Redis(REDIS_URL) : null;

interface VerifyBatchRouteContext {
  params: Promise<RouteParams>;
}

export async function POST(
  _req: NextRequest,
  context: VerifyBatchRouteContext
) {
  // params is a Promise, so await it directly
  const { id: scheduleId } = await context.params;

  // 1) Get current user + hospitalId
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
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

  // 3) Grab all PENDING + VERIFIED + ERROR constraints for this schedule
  const candidateConstraints = await prisma.dynamicConstraint.findMany({
    where: {
      scheduleId,
      status: {
        in: ["PENDING", "VERIFIED", "ERROR"],
      },
    },
    select: { id: true },
  });

  if (candidateConstraints.length === 0) {
    return NextResponse.json(
      { status: "no_candidate_constraints" },
      { status: 200 }
    );
  }

  const constraintIds = candidateConstraints.map((c) => c.id);

  // 4) Build payload to store in the job row
  const jobPayload = {
    scheduleId,
    constraintIds,
    triggeredByUserId: user.id,
  };

  try {
    // 5a) Create job row in DB (QUEUED)
    const job = await prisma.job.create({
      data: {
        scheduleId,
        type: "VERIFY_CONSTRAINTS_BATCH",
        status: "QUEUED",
        payload: jobPayload,
      },
    });

    // 5b) Build typed worker payload
    const workerPayload: WorkerPayload = {
      jobId: job.id,
      type: "VERIFY_CONSTRAINTS_BATCH",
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

    // 5c) Ensure Redis is available before attempting to enqueue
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

    // 5d) Push payload to Redis queue
    const queueKey = process.env.REDIS_QUEUE ?? "schedule_jobs";
    await redis.lpush(queueKey, JSON.stringify(workerPayload));

    // 5e) Return success
    return NextResponse.json(
      { status: "started", jobId: job.id },
      { status: 200 }
    );
  } catch (error: unknown) {
    console.error("Failed to enqueue verify constraints batch job:", error);

    try {
      const maybeJob = await prisma.job.findFirst({
        where: { scheduleId, type: "VERIFY_CONSTRAINTS_BATCH" },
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
                : "Unknown error enqueuing verify constraints batch job",
            finishedAt: new Date(),
          },
        });
      }
    } catch (updateErr: unknown) {
      console.error(
        "Failed to mark verify constraints batch job as failed:",
        updateErr
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: "Failed to enqueue verify constraints batch job",
      },
      { status: 500 }
    );
  }
}
