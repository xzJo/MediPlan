"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/prisma";
import { getCurrentHospitalId } from "@/server/getCurrentHospitalId";
import { StaffBulkSchema } from "../_shared/schema";
import { getDepartmentsAndLevels } from "../_shared/repo";

function isPrismaError(e: unknown): e is {
  code?: string;
  name?: string;
  meta?: { target?: string[] } | Record<string, unknown>;
  message?: string;
} {
  if (typeof e !== "object" || e === null) return false;
  // it's safe to test for these keys on unknown object
  const obj = e as Record<string, unknown>;
  return (
    typeof obj.code === "string" ||
    typeof obj.name === "string" ||
    (typeof obj.meta === "object" && obj.meta !== null)
  );
}

export async function fetchDepartmentsAndLevels() {
  const hospitalId = await getCurrentHospitalId();
  return getDepartmentsAndLevels(hospitalId);
}

export async function createStaffBulk(rows: unknown) {
  const hospitalId = await getCurrentHospitalId();
  const parsed = StaffBulkSchema.parse(rows);

  const toNull = (v?: string | null) => (v && v.length ? v : null);

  try {
    const res = await prisma.$transaction(
      parsed.map((row) =>
        prisma.staff.create({
          data: {
            hospitalId,
            name: row.name,
            departmentId: toNull(row.departmentId),
            role: row.role,
            staffId: toNull(row.staffId),
            email: row.email.toLowerCase(),
            phone: toNull(row.phone),
            experience: Number.isFinite(row.experience as number)
              ? Number(row.experience)
              : null,
            levelId: toNull(row.levelId),
          },
        })
      )
    );

    revalidatePath("/[locale]/admin/staff/add-manually");

    return {
      ok: true,
      count: res.length,
      messageKey: "toasts.saved",
    } as const;
  } catch (e: unknown) {
    if (isPrismaError(e)) {
      const code = e.code;
      const name = e.name;
      const meta = e.meta;

      const isP2002 =
        code === "P2002" ||
        name === "PrismaClientKnownRequestError" ||
        (Array.isArray(meta?.target) && meta.target.includes("email"));

      if (isP2002) {
        return {
          ok: false,
          error: "unique_violation",
          messageKey: "toasts.uniqueViolation",
          details: { target: meta?.target ?? null },
        } as const;
      }

      return {
        ok: false,
        error: "db_error",
        messageKey: "toasts.dbError",
        details: {
          message: e.message,
          code: e.code,
          meta: e.meta,
        },
      } as const;
    }

    // e is not an object we expect — fallback safe message
    return {
      ok: false,
      error: "db_error",
      messageKey: "toasts.dbError",
      details: { message: typeof e === "string" ? e : "Unknown error" },
    } as const;
  }
}
