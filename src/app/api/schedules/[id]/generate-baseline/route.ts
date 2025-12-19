// apps/mediplan/app/api/schedules/[id]/generate-baseline/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import Redis from "ioredis";
import { getUserRole } from "@/lib/auth/getUserRole";

export const runtime = "nodejs"; // good practice for Redis + Prisma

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
  // console.log("REDIS_URL" + REDIS_URL);
  console.warn("REDIS_URL is not set — enqueue will fail if used at runtime.");
}

const redis: Redis | null = REDIS_URL ? new Redis(REDIS_URL) : null;

// 👇 RouteContext must match what Next generates
interface GenerateBaselineRouteContext {
  params: Promise<RouteParams>;
}

// ---- Route ----
export async function POST(
  req: NextRequest,
  context: GenerateBaselineRouteContext
) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id: scheduleId } = await context.params;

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

    // 4) Push payload to Redis queue
    const queueKey = process.env.REDIS_QUEUE ?? "schedule_jobs";
    await redis.lpush(queueKey, JSON.stringify(jobPayload));

    // 5) Return success
    return NextResponse.json({ success: true, jobId: job.id }, { status: 201 });
  } catch (error: unknown) {
    console.error("Failed to enqueue generate baseline job:", error);

    try {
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
