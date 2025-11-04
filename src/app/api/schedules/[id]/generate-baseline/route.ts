// mediplan/mediplan/src/app/api/schedules/[id]/generate-baseline/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const scheduleId = params.id;

  // create Job
  const job = await prisma.job.create({
    data: {
      scheduleId,
      type: "GENERATE_BASELINE",
      status: "QUEUED",
      payload: {}, // optionally include parameters
    },
  });

  // Optionally: enqueue to Redis
  // await enqueueJob(job.id);

  return NextResponse.json({ success: true, jobId: job.id });
}
