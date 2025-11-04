// mediplan/mediplan/src/app/api/schedules/[id]/constraints/apply/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const scheduleId = params.id;
  const { constraintIds } = await req.json();

  const job = await prisma.job.create({
    data: {
      scheduleId,
      type: "APPLY_CONSTRAINTS",
      status: "QUEUED",
      payload: { constraintIds },
    },
  });

  return NextResponse.json({ success: true, jobId: job.id });
}
