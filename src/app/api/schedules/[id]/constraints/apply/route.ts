import { NextRequest, NextResponse } from "next/server";
import Redis from "ioredis";
import { prisma } from "@/server/prisma";
import { getViewerContext } from "@/server/getCurrentHospitalId";
import { getUserRole } from "@/lib/auth/getUserRole";

export const runtime = "nodejs";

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

// ---- Redis Setup ----
const REDIS_URL = process.env.REDIS_URL ?? undefined;
if (!REDIS_URL) {
  // console.log("REDIS_URL" + REDIS_URL);
  console.warn("REDIS_URL is not set — enqueue will fail if used at runtime.");
}

const redis: Redis | null = REDIS_URL ? new Redis(REDIS_URL) : null;

interface ApplyConstraintsRouteContext {
  params: Promise<RouteParams>;
}

export async function POST(
  req: NextRequest,
  context: ApplyConstraintsRouteContext
) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id: scheduleId } = await context.params;

  const { staffId, hospitalId } = await getViewerContext();

  if (!staffId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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

  const jobPayload = {
    scheduleId,
    constraintIds,
    triggeredByUserId: staffId,
  };

  try {
    const job = await prisma.job.create({
      data: {
        scheduleId,
        type: "APPLY_CONSTRAINTS",
        status: "QUEUED",
        payload: jobPayload,
      },
    });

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
        triggeredByUserId: staffId,
      },
    };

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

    const queueKey = process.env.REDIS_QUEUE ?? "schedule_jobs";
    await redis.lpush(queueKey, JSON.stringify(workerPayload));

    return NextResponse.json(
      { status: "queued", jobId: job.id },
      { status: 202 }
    );
  } catch (error: unknown) {
    console.error("Failed to enqueue apply constraints job:", error);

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
