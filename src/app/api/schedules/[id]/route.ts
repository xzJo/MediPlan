// mediplan/mediplan/src/app/api/schedules/[id]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const { params } = context;
  const scheduleId = params.id;
  const schedule = await prisma.schedule.findUnique({
    where: { id: scheduleId },
    include: {
      constraints: true,
      versions: true,
      jobs: true,
    },
  });

  if (!schedule)
    return NextResponse.json(
      { success: false, error: "Schedule not found" },
      { status: 404 }
    );

  return NextResponse.json({ success: true, data: schedule });
}

export async function DELETE(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const { id } = context.params;

  try {
    // OPTIONAL: add hospital/department authorization checks here

    await prisma.schedule.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Failed to delete schedule:", err);

    return NextResponse.json(
      { success: false, error: "Failed to delete schedule" },
      { status: 500 }
    );
  }
}
