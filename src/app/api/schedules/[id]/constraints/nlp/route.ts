// apps/mediplan/app/api/schedules/[id]/constraints/nlp/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma"; // adjust import to your Prisma client
import { parseConstraint } from "@langchain/parser/parser";
import { getServerSupabaseClient } from "@/utils/supabase/server";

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
    const { text: inputText, priority: inputPriority } = body;
    const priority: "HARD" | "SOFT" =
      inputPriority === "HARD" ? "HARD" : "SOFT";
    if (!inputText) {
      return NextResponse.json(
        { error: "Missing text field" },
        { status: 400 }
      );
    }

    // 3. Create Dynamic Constraint
    const now = new Date();
    const constraint = await prisma.dynamicConstraint.create({
      data: {
        scheduleId,
        constraintKey: `TEMP_${now.getTime()}`, // unique temporary key
        type: null,
        status: "INTERPRETING",
        jsonPayload: {},
        priority: priority,
        createdBy,
      },
    });

    // 4. Call parser (direct client call)
    try {
      const { parsed } = await parseConstraint(inputText, scheduleId, {
        maxRetries: 2,
      });

      // 5. Update DB with parsed JSON
      const updated = await prisma.dynamicConstraint.update({
        where: { id: constraint.id },
        data: {
          constraintKey: parsed.constraintKey,
          status: "PENDING",
          jsonPayload: parsed,
          parsedAt: new Date(),
        },
      });

      // 6. Return result
      return NextResponse.json(
        { constraintId: updated.id, status: updated.status },
        { status: 201 }
      );
    } catch (err: unknown) {
      const parseErr = err as Error & { raw?: unknown };

      await prisma.dynamicConstraint.update({
        where: { id: constraint.id },
        data: {
          status: "ERROR",
          jsonPayload: {
            raw: parseErr.raw ?? "AI output unavailable", // attach the AI output manually
            error: parseErr.message,
          },
        },
      });

      return NextResponse.json(
        { constraintId: constraint.id, status: "ERROR" },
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
