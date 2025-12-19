// mediplan/src/app/api/schedules/[id]/versions/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Assignment } from "@/types/schedule";
import { getUserRole } from "@/lib/auth/getUserRole";

export const runtime = "nodejs";

interface RouteParams {
  id: string;
}

interface VersionsRouteContext {
  params: Promise<RouteParams>;
}

/**
 * Local types that mirror the `include` shape we request from Prisma.
 * These are intentionally small — only the fields we need in the transform.
 */
type TemplateShape = {
  id: string;
  code: string;
  startMinute: number | null;
  endMinute: number | null;
};

type StaffShape = {
  id: string;
  name: string | null;
};

type AssignmentWithRelations = {
  id: string;
  hospitalId: string | null;
  staffId: string | null;
  date: Date;
  templateId: string | null;
  departmentId: string | null;
  scheduleVersionId: string | null;
  locked: boolean;
  note: string | null;
  staff?: StaffShape | null;
  template?: TemplateShape | null;
};

type VersionWithRelations = {
  id: string;
  scheduleId: string;
  name: string | null;
  createdBy: string | null;
  createdAt: Date;
  snapshotPath: string | null;
  isPublished: boolean;
  objectiveValue: number | null;
  solverLogs: string | null;
  assignments?: AssignmentWithRelations[] | null;
  constraintResults?: unknown;
};

export async function GET(_req: NextRequest, context: VersionsRouteContext) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id: scheduleId } = await context.params;

  try {
    const raw = await prisma.scheduleVersion.findMany({
      where: { scheduleId },
      include: {
        assignments: {
          include: {
            staff: {
              select: {
                id: true,
                name: true,
              },
            },
            template: {
              select: {
                id: true,
                code: true,
                startMinute: true,
                endMinute: true,
              },
            },
          },
        },
        constraintResults: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const versions = raw as VersionWithRelations[];

    const transformedVersions = versions.map((version) => ({
      id: version.id,
      scheduleId: version.scheduleId,
      name: version.name,
      createdBy: version.createdBy,
      createdAt: version.createdAt.toISOString(),
      snapshotPath: version.snapshotPath,
      isPublished: version.isPublished,
      objectiveValue: version.objectiveValue,
      solverLogs: version.solverLogs,
      assignments: (version.assignments ?? []).map((assignment) => ({
        id: assignment.id,
        hospitalId: assignment.hospitalId,
        staffId: assignment.staffId,
        staffName: assignment.staff?.name ?? null,
        date: assignment.date.toISOString().split("T")[0],
        templateId: assignment.templateId,
        templateCode: assignment.template?.code ?? null,
        departmentId: assignment.departmentId,
        scheduleVersionId: assignment.scheduleVersionId,
        locked: assignment.locked,
        note: assignment.note,
        code: assignment.template?.code ?? null,
        startMinute:
          typeof assignment.template?.startMinute === "number"
            ? assignment.template.startMinute
            : null,
        endMinute:
          typeof assignment.template?.endMinute === "number"
            ? assignment.template.endMinute
            : null,
      })),
      constraintResults: version.constraintResults,
    }));

    return NextResponse.json(transformedVersions);
  } catch (error) {
    console.error("Error fetching schedule versions:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch schedule versions" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest, context: VersionsRouteContext) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id: scheduleId } = await context.params;

  try {
    const body = await req.json();
    const { assignments } = body as { assignments: Assignment[] };

    if (!assignments || !Array.isArray(assignments)) {
      return NextResponse.json(
        { success: false, error: "Assignments array is required" },
        { status: 400 }
      );
    }

    const schedule = await prisma.schedule.findUnique({
      where: { id: scheduleId },
      select: { id: true, hospitalId: true, departmentId: true },
    });

    if (!schedule) {
      return NextResponse.json(
        { success: false, error: "Schedule not found" },
        { status: 404 }
      );
    }

    const newVersion = await prisma.scheduleVersion.create({
      data: {
        scheduleId,
      },
    });

    const assignmentData = assignments.map((a) => ({
      hospitalId: schedule.hospitalId,
      staffId: a.staffId,
      date: new Date(a.date),
      templateId: a.templateId,
      departmentId: schedule.departmentId,
      locked: a.locked ?? false,
      note: a.note ?? null,
      scheduleVersionId: newVersion.id,
    }));

    await prisma.assignment.createMany({
      data: assignmentData,
    });

    const createdVersion = await prisma.scheduleVersion.findUnique({
      where: { id: newVersion.id },
      include: {
        assignments: {
          include: {
            staff: {
              select: {
                id: true,
                name: true,
              },
            },
            template: {
              select: {
                id: true,
                code: true,
                startMinute: true,
                endMinute: true,
              },
            },
          },
        },
      },
    });

    if (!createdVersion) {
      throw new Error("Failed to fetch created version");
    }

    const transformedVersion = {
      id: createdVersion.id,
      scheduleId: createdVersion.scheduleId,
      name: createdVersion.name,
      createdBy: createdVersion.createdBy,
      createdAt: createdVersion.createdAt.toISOString(),
      snapshotPath: createdVersion.snapshotPath,
      isPublished: createdVersion.isPublished,
      objectiveValue: createdVersion.objectiveValue,
      solverLogs: createdVersion.solverLogs,
      assignments: (createdVersion.assignments ?? []).map((assignment) => ({
        id: assignment.id,
        hospitalId: assignment.hospitalId,
        staffId: assignment.staffId,
        staffName: assignment.staff?.name ?? null,
        date: assignment.date.toISOString().split("T")[0],
        templateId: assignment.templateId,
        templateCode: assignment.template?.code ?? null,
        departmentId: assignment.departmentId,
        scheduleVersionId: assignment.scheduleVersionId,
        locked: assignment.locked,
        note: assignment.note,
        code: assignment.template?.code ?? null,
        startMinute:
          typeof assignment.template?.startMinute === "number"
            ? assignment.template.startMinute
            : null,
        endMinute:
          typeof assignment.template?.endMinute === "number"
            ? assignment.template.endMinute
            : null,
      })),
    };

    return NextResponse.json(transformedVersion);
  } catch (error) {
    console.error("Error creating schedule version:", error);
    return NextResponse.json(
      { success: false, error: "Failed to create schedule version" },
      { status: 500 }
    );
  }
}
