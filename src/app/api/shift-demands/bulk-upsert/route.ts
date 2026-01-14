import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { AppRole, JobRole } from "@/generated/prisma";

export const runtime = "nodejs";

type BulkUpsertItem = {
  date: string;
  templateCode: string;
  required: number;
};

type BulkUpsertBody = {
  departmentId: string;
  items: BulkUpsertItem[];
};

export async function POST(req: NextRequest) {
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: { getAll: () => cookieStore.getAll(), setAll: () => {} },
      }
    );

    let body: BulkUpsertBody;
    try {
      body = (await req.json()) as BulkUpsertBody;
    } catch (e) {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { departmentId, items } = body;

    if (!departmentId || !items || !Array.isArray(items)) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }
    if (items.length > 5000) {
      return NextResponse.json({ error: "Too many items" }, { status: 400 });
    }

    const templateCodes = Array.from(new Set(items.map((i) => i.templateCode)));

    const [profile, templates] = await Promise.all([
      prisma.profile.findUnique({
        where: { id: user.id },
        select: {
          hospitalId: true,
          role: true,
          staff: { select: { role: true, departmentId: true } },
        },
      }),
      prisma.shiftTemplate.findMany({
        where: {
          departmentId,
          code: { in: templateCodes },
        },
        select: { id: true, code: true },
      }),
    ]);

    if (!profile || !profile.hospitalId) {
      return NextResponse.json({ error: "Profile not found" }, { status: 401 });
    }

    const hospitalId = profile.hospitalId;

    const isDeptScheduler =
      profile.role === AppRole.scheduler &&
      profile.staff?.role === JobRole.SCHEDULER &&
      profile.staff.departmentId === departmentId;

    if (!isDeptScheduler) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (templates.length !== templateCodes.length) {
      return NextResponse.json(
        { error: "Invalid template codes supplied" },
        { status: 400 }
      );
    }

    const templateMap = new Map<string, string>(
      templates.map((t) => [t.code, t.id])
    );

    const normalized = [];
    for (const item of items) {
      if (typeof item.required !== "number" || item.required < 0) continue;

      const tId = templateMap.get(item.templateCode);
      if (!tId) continue;

      normalized.push({
        hospitalId,
        departmentId,
        templateId: tId,
        date: new Date(item.date + "T00:00:00.000Z"),
        required: item.required,
      });
    }

    const toDelete = normalized.filter((i) => i.required === 0);
    const toUpsert = normalized.filter((i) => i.required > 0);

    await prisma.$transaction(async (tx) => {
      // A) Delete 0s
      if (toDelete.length > 0) {
        await tx.shiftDemand.deleteMany({
          where: {
            hospitalId,
            departmentId,
            OR: toDelete.map((i) => ({
              templateId: i.templateId,
              date: i.date,
            })),
          },
        });
      }

      // B) Upsert > 0s
      if (toUpsert.length > 0) {
        await tx.shiftDemand.createMany({
          data: toUpsert,
          skipDuplicates: true,
        });

        const valuesPlaceholders = toUpsert
          .map((_, i) => {
            const offset = i * 5;
            return `($${offset + 1}::uuid, $${offset + 2}::uuid, $${
              offset + 3
            }::text, $${offset + 4}::date, $${offset + 5}::int)`;
          })
          .join(",\n");

        const flatParams = toUpsert.flatMap((i) => [
          i.hospitalId,
          i.departmentId,
          i.templateId,
          i.date,
          i.required,
        ]);

        await tx.$executeRawUnsafe(
          `
          UPDATE "shift_demands" sd
          SET 
            "required" = v.required,
            "updatedAt" = now()
          FROM (
            VALUES
              ${valuesPlaceholders}
          ) AS v("hospitalId","departmentId","templateId","date","required")
          WHERE
            sd."hospitalId" = v."hospitalId"
            AND sd."departmentId" = v."departmentId"
            AND sd."templateId" = v."templateId"
            AND sd."date" = v."date"::date
          `,
          ...flatParams
        );
      }
    });

    return NextResponse.json({
      success: true,
      updated: toUpsert.length,
      deleted: toDelete.length,
    });
  } catch (error) {
    console.error("Bulk Upsert Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
