// apps/mediplan/app/api/schedules/[id]/constraints/nlp/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma"; // adjust import to your Prisma client
import { parseConstraint } from "@langchain/parser/parser";
import { authorizeUser } from "@/lib/authorize";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const scheduleId = params.id;

  try {
    // 1. Authorization check
    const user = await authorizeUser(req);
    if (!user)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const allowedRoles = ["scheduler"];
    if (!allowedRoles.includes(user.role ?? "")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // 2. Parse request body
    const body = await req.json();
    const { text: inputText } = body;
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
        priority: "SOFT",
        createdBy: user.id ?? null,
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
            raw: parseErr.raw ?? null,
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
