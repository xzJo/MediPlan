// src/app/api/schedules/[id]/assignments/[assignmentId]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { getUserRole } from "@/lib/auth/getUserRole";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string; assignmentId: string }> }
) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id: scheduleId, assignmentId } = await context.params;

  try {
    // Find the assignment to ensure it exists and belongs to the schedule
    const assignment = await prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: {
        scheduleVersion: {
          include: {
            schedule: true,
          },
        },
      },
    });

    if (!assignment || assignment.scheduleVersion?.scheduleId !== scheduleId) {
      return NextResponse.json(
        { error: "Assignment not found" },
        { status: 404 }
      );
    }

    // Delete the assignment
    await prisma.assignment.delete({
      where: { id: assignmentId },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error(
      "[DELETE /api/schedules/[id]/assignments/[assignmentId]] Failed for assignment",
      assignmentId,
      err
    );
    return NextResponse.json(
      { error: "Failed to delete assignment" },
      { status: 500 }
    );
  }
}
