// mediplan/mediplan/src/app/api/schedules/[id]/constraints/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  const scheduleId = params.id;
  const constraints = await prisma.dynamicConstraint.findMany({
    where: { scheduleId },
    include: { verifications: true },
  });

  return NextResponse.json(constraints);
}
