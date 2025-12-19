// src/app/api/schedules/[id]/assignments/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import type { Assignment } from "@/generated/prisma";
import { getUserRole } from "@/lib/auth/getUserRole";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id: scheduleId } = await context.params;

  try {
    const latestVersion = await prisma.scheduleVersion.findFirst({
      where: { scheduleId },
      orderBy: { createdAt: "desc" },
      include: {
        assignments: true,
      },
    });

    if (!latestVersion) {
      return NextResponse.json({
        scheduleId,
        scheduleVersionId: null,
        assignments: [],
      });
    }

    // Explicit type for stronger typing + no `any`
    const assignments = (latestVersion.assignments as Assignment[]).map(
      (a) => ({
        id: a.id,
        scheduleVersionId: a.scheduleVersionId,
        staffId: a.staffId,
        templateId: a.templateId,
        date: a.date,
        locked: a.locked ?? false,
        // No dynamic fields here – UI will enrich using maps
        templateCode: null as string | null,
        staffName: null as string | null,
      })
    );

    return NextResponse.json({
      scheduleId,
      scheduleVersionId: latestVersion.id,
      assignments,
    });
  } catch (err) {
    console.error(
      "[GET /api/schedules/[id]/assignments] Failed for schedule",
      scheduleId,
      err
    );
    return NextResponse.json(
      { error: "Failed to fetch assignments" },
      { status: 500 }
    );
  }
}
