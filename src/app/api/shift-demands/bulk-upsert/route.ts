// app/api/shift-demands/bulk-upsert/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { AppRole, JobRole } from "@/generated/prisma";
import { getUserRole } from "@/lib/auth/getUserRole";

export const runtime = "nodejs";

type BulkUpsertItem = {
  date: string; // "2025-01-12"
  templateCode: string; // stable external identifier
  required: number; // integer >= 0
};

type BulkUpsertBody = {
  departmentId: string;
  items: BulkUpsertItem[];
};

type CookieValue = { value?: string } | undefined;
type CookieStoreLike = {
  get: (name: string) => CookieValue;
  set?: (name: string, value: string, options?: CookieOptions) => void;
};

function isWritable(
  store: CookieStoreLike
): store is Required<CookieStoreLike> {
  return typeof store.set === "function";
}

interface UserContext {
  userId: string;
  hospitalId: string;
  role: AppRole;
  staff: { id: string; role: JobRole; departmentId: string | null } | null;
}

async function getUserContext(): Promise<UserContext> {
  const raw = await cookies();
  const cookieStore = raw as unknown as CookieStoreLike;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options?: CookieOptions) {
          if (isWritable(cookieStore)) cookieStore.set(name, value, options);
        },
        remove(name: string, options?: CookieOptions) {
          if (isWritable(cookieStore))
            cookieStore.set(name, "", { ...options, maxAge: 0 });
        },
      },
    }
  );

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new Error("notAuthenticated");
  }

  const profile = await prisma.profile.findUnique({
    where: { id: user.id },
    include: { staff: true },
  });

  if (!profile?.hospitalId) throw new Error("hospitalNotFound");

  return {
    userId: user.id,
    hospitalId: profile.hospitalId,
    role: profile.role,
    staff: profile.staff,
  };
}

async function validateSchedulerAccess(
  userContext: UserContext,
  departmentId: string
): Promise<boolean> {
  const { role, staff } = userContext;

  if (role === AppRole.admin) return true;

  if (
    role === AppRole.scheduler &&
    staff?.role === JobRole.SCHEDULER &&
    staff.departmentId === departmentId
  ) {
    return true;
  }

  return false;
}

// // function logOperation(
// //   operation: string,
// //   userId: string,
// //   hospitalId: string,
// //   departmentId: string,
// //   entity: string,
// //   entityId: string,
// //   before?: Record<string, unknown> | null,
// //   after?: Record<string, unknown>
// // ) {
// //   console.log(
// //     JSON.stringify({
// //       timestamp: new Date().toISOString(),
// //       operation,
// //       userId,
// //       hospitalId,
// //       departmentId,
// //       entity,
// //       entityId,
// //       before,
// //       after,
// //     })
// //   );
// // }

// type UpsertOp = {
//   type: "upsert";
//   data: {
//     hospitalId: string;
//     departmentId: string;
//     date: Date;
//     templateId: string;
//     required: number;
//   };
// };

export async function POST(req: NextRequest) {
  const role = await getUserRole();

  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (role !== "scheduler") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  /* ---------- Auth ---------- */
  let userContext;
  try {
    userContext = await getUserContext();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { hospitalId, staff } = userContext;

  /* ---------- Body ---------- */
  let body: BulkUpsertBody;
  try {
    body = (await req.json()) as BulkUpsertBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 }
    );
  }

  const { departmentId, items } = body;

  if (
    !departmentId ||
    typeof departmentId !== "string" ||
    !Array.isArray(items) ||
    items.length === 0
  ) {
    return NextResponse.json(
      {
        error:
          "Invalid payload: departmentId must be a string, items must be a non-empty array",
      },
      { status: 400 }
    );
  }

  // Validate each item
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || typeof item !== "object") {
      return NextResponse.json(
        { error: `Invalid item at index ${i}: must be an object` },
        { status: 400 }
      );
    }
    if (typeof item.date !== "string") {
      return NextResponse.json(
        { error: `Invalid date at index ${i}: must be a string` },
        { status: 400 }
      );
    }
    if (typeof item.templateCode !== "string") {
      return NextResponse.json(
        { error: `Invalid templateCode at index ${i}: must be a string` },
        { status: 400 }
      );
    }
    if (
      typeof item.required !== "number" ||
      !Number.isInteger(item.required) ||
      item.required < 0
    ) {
      return NextResponse.json(
        {
          error: `Invalid required at index ${i}: must be a non-negative integer`,
        },
        { status: 400 }
      );
    }
    // Validate date format
    const date = new Date(item.date + "T00:00:00.000Z");
    if (isNaN(date.getTime())) {
      return NextResponse.json(
        { error: `Invalid date format at index ${i}: must be YYYY-MM-DD` },
        { status: 400 }
      );
    }
  }
  const allowed = await validateSchedulerAccess(userContext, departmentId);

  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Verify department exists and belongs to hospital
  let department;
  try {
    department = await prisma.department.findUnique({
      where: { id: departmentId, hospitalId },
    });
  } catch (error) {
    console.error("Error fetching department:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }

  if (!department) {
    return NextResponse.json(
      { error: "Department not found" },
      { status: 400 }
    );
  }

  if (items.length > 5000) {
    return NextResponse.json({ error: "Too many items" }, { status: 400 });
  }

  /* ---------- Resolve templates ---------- */
  const templateCodes = Array.from(new Set(items.map((i) => i.templateCode)));

  let templates;
  try {
    templates = await prisma.shiftTemplate.findMany({
      where: {
        departmentId,
        code: { in: templateCodes },
      },
      select: { id: true, code: true },
    });
  } catch (error) {
    console.error("Error fetching shift templates:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }

  if (templates.length !== templateCodes.length) {
    return NextResponse.json(
      { error: "Invalid template code supplied" },
      { status: 400 }
    );
  }

  const templateMap = new Map<string, string>(
    templates.map((t) => [t.code, t.id])
  );

  /* ---------- Normalize ---------- */
  const normalized = items.map((i) => ({
    hospitalId,
    departmentId,
    templateId: templateMap.get(i.templateCode)!,
    date: new Date(i.date + "T00:00:00.000Z"),
    required: i.required,
  }));

  /* ---------- Split ---------- */
  const toDelete = normalized.filter((i) => i.required === 0);
  const toUpsert = normalized.filter((i) => i.required > 0);

  /* ---------- Transaction ---------- */
  try {
    await prisma.$transaction(async (tx) => {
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

      if (toUpsert.length > 0) {
        // create missing rows
        await tx.shiftDemand.createMany({
          data: toUpsert,
          skipDuplicates: true,
        });

        // update required values
        const valuesPlaceholders = toUpsert
          .map((_, i) => {
            const offset = i * 5; // 5 values per row
            return `($${offset + 1}::uuid, $${offset + 2}::uuid, $${
              offset + 3
            }, $${offset + 4}::date, $${offset + 5})`;
          })
          .join(",\n");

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
          AND sd."date" = v."date"
        `,
          ...toUpsert.flatMap((i) => [
            i.hospitalId,
            i.departmentId,
            i.templateId,
            i.date,
            i.required,
          ])
        );
      }
    });
  } catch (error) {
    console.error("Database transaction error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }

  // Log updatedAt for validation
  if (toUpsert.length > 0) {
    const sample = await prisma.shiftDemand.findUnique({
      where: {
        hospitalId_departmentId_date_templateId: {
          hospitalId: toUpsert[0].hospitalId,
          departmentId: toUpsert[0].departmentId,
          date: toUpsert[0].date,
          templateId: toUpsert[0].templateId,
        },
      },
      select: { updatedAt: true },
    });
    console.log("Sample updatedAt after bulk upsert:", sample?.updatedAt);
  }

  return NextResponse.json({
    success: true,
    updated: toUpsert.length,
    deleted: toDelete.length,
  });
}
