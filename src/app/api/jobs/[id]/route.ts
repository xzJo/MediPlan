import { NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { getUser } from "@/lib/get-user";

export const runtime = "nodejs";

interface JobResponse {
  id: string;
  status: string;
  error: string | null;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  result: unknown;
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    // 1. Parallelize Auth and Params extraction
    const [auth, { id }] = await Promise.all([getUser(), context.params]);

    // 2. Strict Auth Check
    if (!auth?.profile) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (auth.profile.role !== "scheduler") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // 3. Fetch Job with Security Check
    // Ensure the job belongs to the same hospital as the scheduler
    const job = await prisma.job.findUnique({
      where: { id },
      include: {
        schedule: {
          select: { hospitalId: true },
        },
      },
    });

    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    // Security: Prevent schedulers from snooping on other hospitals
    if (job.schedule?.hospitalId !== auth.profile.hospitalId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // 4. Safe Result Parsing (Avoid 'any')
    let result: unknown = null;
    if (job.resultPath) {
      try {
        result = JSON.parse(job.resultPath);
      } catch {
        result = job.resultPath;
      }
    }

    // 5. Clean Typed Response
    const response: JobResponse = {
      id: job.id,
      status: job.status,
      error: job.error,
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
      result,
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error("GET Job detail error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
