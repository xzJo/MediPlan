// app/[locale]/admin/staff/add-manually/action.ts
"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/prisma";
import { getCurrentHospitalId } from "@/server/getCurrentHospitalId";
import { StaffBulkSchema } from "../_shared/schema";
import { getDepartmentsAndLevels } from "../_shared/repo";
import { Prisma } from "@/generated/prisma";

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
            role: row.role, // or map UI→DB here if UI is lowercase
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

    // Invalidate the staff listing page if you have one:
    // revalidatePath(`/${locale}/admin/staff`); // if you have locale handy
    // or just revalidate current route:
    revalidatePath("/[locale]/admin/staff/add-manually");

    return { ok: true, count: res.length } as const;
  } catch (e) {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === "P2002"
    ) {
      return {
        ok: false,
        error: "unique_violation",
        detail:
          "Email or Staff ID already exists in this hospital. Please fix duplicates and try again.",
      } as const;
    }
    return {
      ok: false,
      error: "db_error",
      detail: e instanceof Error ? e.message : "Database error",
    } as const;
  }
}
