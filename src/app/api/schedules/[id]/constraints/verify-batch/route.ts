// mediplan/mediplan/src/app/api/schedules/[id]/constraints/verify-batch/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { constraintIds } = await req.json();
  const scheduleId = params.id;

  if (!constraintIds || !Array.isArray(constraintIds))
    return NextResponse.json(
      { success: false, error: "Invalid constraint IDs" },
      { status: 400 }
    );

  const job = await prisma.job.create({
    data: {
      scheduleId,
      type: "VERIFY_CONSTRAINTS",
      status: "QUEUED",
      payload: { constraintIds },
    },
  });

  return NextResponse.json({ success: true, jobId: job.id });
}
