import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { Prisma } from "@/generated/prisma";
import { getUserRole } from "@/lib/auth/getUserRole";

export const runtime = "nodejs";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: { getAll: () => cookieStore.getAll(), setAll: () => {} },
      }
    );
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const { code, startMinute, endMinute, isNight } = body;

    const [profile, existingTemplate] = await Promise.all([
      prisma.profile.findUnique({
        where: { id: user.id },
        select: {
          hospitalId: true,
          role: true,
          staff: { select: { departmentId: true, role: true } },
        },
      }),
      prisma.shiftTemplate.findUnique({
        where: { id },
        select: { hospitalId: true, departmentId: true },
      }),
    ]);

    if (!profile || profile.role !== "scheduler") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (
      !existingTemplate ||
      existingTemplate.hospitalId !== profile.hospitalId
    ) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const isDepartmentScheduler =
      profile.staff?.role === "SCHEDULER" &&
      profile.staff.departmentId === existingTemplate.departmentId;

    if (!isDepartmentScheduler) {
      return NextResponse.json(
        { error: "Not authorized for this department" },
        { status: 403 }
      );
    }

    try {
      const updatedTemplate = await prisma.shiftTemplate.update({
        where: { id },
        data: {
          code,
          startMinute,
          endMinute,
          isNight,
        },
      });

      return NextResponse.json(updatedTemplate);
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002"
      ) {
        return NextResponse.json(
          { error: "A shift template with this code already exists." },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error("Update Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const cascadeDemands = searchParams.get("cascadeDemands") === "true";
    const cascadeAll = searchParams.get("cascadeAll") === "true";

    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: { getAll: () => cookieStore.getAll(), setAll: () => {} },
      }
    );
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const [profile, template] = await Promise.all([
      prisma.profile.findUnique({
        where: { id: user.id },
        select: {
          hospitalId: true,
          role: true,
          staff: { select: { role: true, departmentId: true } },
        },
      }),
      prisma.shiftTemplate.findUnique({
        where: { id },
        select: { hospitalId: true, departmentId: true },
      }),
    ]);

    if (!profile || profile.role !== "scheduler")
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (!template)
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (template.hospitalId !== profile.hospitalId)
      return NextResponse.json({ error: "Not found" }, { status: 404 });

    if (cascadeAll) {
      await prisma.$transaction([
        prisma.shiftDemand.deleteMany({ where: { templateId: id } }),
        prisma.assignment.deleteMany({ where: { templateId: id } }),
        prisma.unavailability.deleteMany({ where: { templateId: id } }),
        prisma.shiftTemplate.delete({ where: { id } }),
      ]);
      return NextResponse.json({ success: true });
    }

    const [demandCount, assignmentCount, unavailCount] = await Promise.all([
      prisma.shiftDemand.count({ where: { templateId: id } }),
      prisma.assignment.count({ where: { templateId: id } }),
      prisma.unavailability.count({ where: { templateId: id } }),
    ]);

    const hasDependents = demandCount + assignmentCount + unavailCount > 0;

    if (hasDependents && !cascadeDemands) {
      return NextResponse.json(
        {
          error: "Dependencies detected",
          demands: demandCount,
          assignments: assignmentCount,
          unavailabilities: unavailCount,
        },
        { status: 409 }
      );
    }

    if (cascadeDemands && (assignmentCount > 0 || unavailCount > 0)) {
      return NextResponse.json(
        {
          error: "Cannot delete: Template has assignments/unavailabilities",
        },
        { status: 409 }
      );
    }

    if (cascadeDemands) {
      await prisma.$transaction([
        prisma.shiftDemand.deleteMany({ where: { templateId: id } }),
        prisma.shiftTemplate.delete({ where: { id } }),
      ]);
    } else {
      await prisma.shiftTemplate.delete({ where: { id } });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete Error", error);
    return NextResponse.json({ error: "Internal Error" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return PATCH(req, ctx);
}
