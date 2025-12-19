// mediplan/mediplan/src/app/api/schedules/[id]/constraints/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSupabaseClient } from "@/utils/supabase/server";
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

  const params = await context.params;
  const scheduleId = params.id;
  const constraints = await prisma.dynamicConstraint.findMany({
    where: { scheduleId },
    include: { verifications: true },
  });

  return NextResponse.json(constraints);
}

export async function POST(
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

  const params = await context.params;
  const scheduleId = params.id;

  try {
    // Authorization check
    const supabase = await getServerSupabaseClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const user = session?.user;
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const createdBy = user?.id || null;
    const body = await req.json();
    const { priority, description, notes, scope } = body;

    // Create the constraint
    const constraint = await prisma.dynamicConstraint.create({
      data: {
        scheduleId,
        constraintKey: `MANUAL_${Date.now()}`, // temporary key
        priority: priority || "SOFT",
        jsonPayload: {
          description,
          notes,
          scope,
        } as ConstraintPayload,
        status: "PENDING",
        createdBy,
      },
    });

    return NextResponse.json(constraint, { status: 201 });
  } catch (err) {
    console.error("POST constraint failed:", err);
    return NextResponse.json(
      { error: "Failed to create constraint" },
      { status: 500 }
    );
  }
}
