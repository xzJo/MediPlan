import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getUserRole } from "@/lib/auth/getUserRole";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id: scheduleId } = await context.params;

    const result = await prisma.dynamicConstraint.updateMany({
      where: {
        scheduleId,
        status: {
          in: ["VERIFIED", "APPLIED", "ERROR", "INTERPRETING"],
        },
      },
      data: {
        status: "PENDING",
        parsedAt: null,
        updatedAt: new Date(),
      },
    });

    return NextResponse.json({
      updatedCount: result.count,
    });
  } catch (err) {
    console.error("Reset constraint status failed:", err);
    return NextResponse.json(
      { error: "Failed to reset constraint status" },
      { status: 500 }
    );
  }
}
