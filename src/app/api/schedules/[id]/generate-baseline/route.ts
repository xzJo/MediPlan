// apps/mediplan/app/api/schedules/[id]/generate-baseline/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import Redis from "ioredis";

// ---- Types ----
interface RouteParams {
  id: string;
}

interface WorkerPayload {
  jobId: string;
  type: "GENERATE_BASELINE";
  scheduleId: string;
  createdAt: string;
  payload: {
    solverConfig: {
      timeLimitSec: number;
    };
  };
}

// ---- Redis Setup ----
const REDIS_URL = process.env.REDIS_URL ?? undefined;
if (!REDIS_URL) {
  console.log("REDIS_URL" + REDIS_URL);
  console.warn("REDIS_URL is not set — enqueue will fail if used at runtime.");
}

// Only create a Redis client when we have a URL; otherwise keep null and handle later.
const redis: Redis | null = REDIS_URL ? new Redis(REDIS_URL) : null;

// ---- Route ----
export async function POST(
  req: NextRequest,
  context: { params: RouteParams } | { params: Promise<RouteParams> }
) {
  // Safely await params whether it's sync or async
  const rawParams =
    "then" in context.params ? await context.params : context.params;
  const scheduleId = rawParams.id;

  try {
    // 1) Create job row in DB (QUEUED)
    const job = await prisma.job.create({
      data: {
        scheduleId,
        type: "GENERATE_BASELINE",
        status: "QUEUED",
        payload: {}, // optional job metadata
      },
    });

    // 2) Build typed worker payload
    const jobPayload: WorkerPayload = {
      jobId: job.id,
      type: "GENERATE_BASELINE",
      scheduleId,
      createdAt:
        typeof job.createdAt?.toISOString === "function"
          ? job.createdAt.toISOString()
          : new Date().toISOString(),
      payload: {
        solverConfig: {
          timeLimitSec: 60,
        },
      },
    };

    // 3) Ensure Redis is available before attempting to enqueue
    if (!redis) {
      // Mark job failed with helpful error so operator can diagnose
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

    // 4) Push payload to Redis queue (workers should BRPOP / BLPOP from this key)
    const queueKey = process.env.REDIS_QUEUE ?? "schedule_jobs";
    await redis.lpush(queueKey, JSON.stringify(jobPayload));

    // 5) Return success
    return NextResponse.json({ success: true, jobId: job.id }, { status: 201 });
  } catch (error: unknown) {
    // Log and update job if possible
    console.error("Failed to enqueue generate baseline job:", error);

    // If a job was created but failed later, attempt to mark it failed (best-effort)
    try {
      // try to find the last job for this schedule with QUEUED status
      const maybeJob = await prisma.job.findFirst({
        where: { scheduleId, type: "GENERATE_BASELINE" },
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
                : "Unknown error enqueuing job",
            finishedAt: new Date(),
          },
        });
      }
    } catch (updateErr: unknown) {
      console.error(
        "Failed to mark job as failed after enqueue error:",
        updateErr
      );
    }

    return NextResponse.json(
      { success: false, error: "Failed to queue job" },
      { status: 500 }
    );
  }
}
