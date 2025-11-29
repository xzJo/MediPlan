import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string; constraintId: string }> }
) {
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
