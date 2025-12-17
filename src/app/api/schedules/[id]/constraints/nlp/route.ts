// apps/mediplan/app/api/schedules/[id]/constraints/nlp/route.ts
import { NextRequest, NextResponse } from "next/server";
import { parseConstraint } from "@langchain/parser/parser";
import { getServerSupabaseClient } from "@/utils/supabase/server";
import { saveResolvedConstraint } from "../../../../../../../services/constraints/saveConstraint";

import { prisma } from "@/lib/prisma";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  const scheduleId = params.id;

  try {
    // 1. Authorization check via internal API call
    const supabase = await getServerSupabaseClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const user = session?.user;
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const createdBy = user?.id || null;
    const userId = user.id;

    const roleRes = await fetch(`${req.nextUrl.origin}/api/get-user-role`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });

    if (!roleRes.ok) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { ok, role } = await roleRes.json();
    if (!ok || role !== "scheduler") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // 2. Parse request body
    const body = await req.json();
    const { text: inputText, priority: inputPriority, constraintId } = body;
    const priority: "HARD" | "SOFT" =
      inputPriority === "HARD" ? "HARD" : "SOFT";
    if (!inputText) {
      return NextResponse.json(
        { error: "Missing text field" },
        { status: 400 }
      );
    }

    // 3. Get schedule details
    const schedule = await prisma.schedule.findUnique({
      where: { id: scheduleId },
      select: { hospitalId: true, departmentId: true },
    });

    if (!schedule) {
      return NextResponse.json(
        { error: "Schedule not found" },
        { status: 404 }
      );
    }

    // 4. Call parser (direct client call)
    try {
      const { parsed } = await parseConstraint(
        inputText,
        scheduleId,
        schedule.hospitalId,
        schedule.departmentId,
        {
          maxRetries: 2,
        }
      );

      // 5. Save resolved constraint through entity-resolution pipeline
      const result = await saveResolvedConstraint({
        scheduleId,
        parsedObj: parsed,
        priority,
        createdBy,
        constraintId,
      });

      // 6. Return result
      return NextResponse.json(
        { constraintId: result.constraintId, status: result.status },
        { status: 201 }
      );
    } catch (err: unknown) {
      const parseErr = err as Error & { raw?: unknown };

      const constraint = constraintId
        ? await prisma.dynamicConstraint.update({
            where: { id: constraintId },
            data: {
              constraintKey: `PARSE_ERROR_${Date.now()}`,
              priority,
              status: "ERROR",
              jsonPayload: {
                error: parseErr.message,
                raw: parseErr.raw ?? "AI output unavailable",
              },
              parsedAt: new Date(),
              updatedAt: new Date(),
            },
          })
        : await prisma.dynamicConstraint.create({
            data: {
              scheduleId,
              constraintKey: `PARSE_ERROR_${Date.now()}`,
              priority,
              status: "ERROR",
              jsonPayload: {
                error: parseErr.message,
                raw: parseErr.raw ?? "AI output unavailable",
              },
              parsedAt: new Date(),
              createdBy,
            },
          });

      return NextResponse.json(
        { constraintId: constraint.id, status: constraint.status },
        { status: 201 }
      );
    }
  } catch (err) {
    console.error("Unexpected error in NLP route:", err);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
