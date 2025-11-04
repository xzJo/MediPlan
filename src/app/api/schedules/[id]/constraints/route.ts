// mediplan/mediplan/src/app/api/schedules/[id]/constraints/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const constraints = await prisma.dynamicConstraint.findMany({
    where: { scheduleId: params.id },
    include: { verifications: true },
  });

  return NextResponse.json({ success: true, data: constraints });
}
