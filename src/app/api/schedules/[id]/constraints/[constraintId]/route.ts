import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getUserRole } from "@/lib/auth/getUserRole";

type ConstraintPayload = {
  description: string;
  notes?: string;
  scope?: {
    hospitalId?: string;
    departmentId?: string;
    levelId?: string;
    levelIds?: string[];
    staffIds?: string[];
    shiftTemplateIds?: string[];
    dayOfWeek?: string[];
    startDate?: string;
    endDate?: string;
  };
};

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string; constraintId: string }> }
) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const params = await context.params;
    const { id: scheduleId, constraintId } = params;

    // Verify exists & belongs to schedule
    const existing = await prisma.dynamicConstraint.findFirst({
      where: { id: constraintId, scheduleId },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Constraint not found" },
        { status: 404 }
      );
    }

    const body = await req.json();
    const { priority, description, notes, scope } = body;

    const existingPayload =
      (existing?.jsonPayload as Record<string, unknown>) || {};

    // Update the constraint
    const updated = await prisma.dynamicConstraint.update({
      where: { id: constraintId },
      data: {
        priority,
        jsonPayload: {
          ...existingPayload,
          description,
          notes,
          scope,
        } as ConstraintPayload,
        status: "PENDING", // Reset status on manual update
        updatedAt: new Date(),
      },
    });

    return NextResponse.json(updated);
  } catch (err) {
    console.error("PUT constraint failed:", err);
    return NextResponse.json(
      { error: "Failed to update constraint" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string; constraintId: string }> }
) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const params = await context.params;
    const { id: scheduleId, constraintId } = params;

    // Verify exists & belongs to schedule
    const existing = await prisma.dynamicConstraint.findFirst({
      where: { id: constraintId, scheduleId },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Constraint not found" },
        { status: 404 }
      );
    }

    // delete verifications first (if constraint has dependent rows)
    await prisma.constraintVerification.deleteMany({
      where: { dynamicConstraintId: constraintId },
    });

    // delete constraint
    await prisma.dynamicConstraint.delete({
      where: { id: constraintId },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("DELETE constraint failed:", err);
    return NextResponse.json(
      { error: "Failed to delete constraint" },
      { status: 500 }
    );
  }
}
