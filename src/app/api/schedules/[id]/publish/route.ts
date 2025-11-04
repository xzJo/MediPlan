import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const scheduleId = params.id;

  const latestVersion = await prisma.scheduleVersion.findFirst({
    where: { scheduleId },
    orderBy: { createdAt: "desc" },
  });

  if (!latestVersion)
    return NextResponse.json(
      { success: false, error: "No versions to publish" },
      { status: 400 }
    );

  await prisma.scheduleVersion.update({
    where: { id: latestVersion.id },
    data: { isPublished: true },
  });

  await prisma.schedule.update({
    where: { id: scheduleId },
    data: { status: "POSTED" },
  });

  return NextResponse.json({ success: true, data: latestVersion });
}
