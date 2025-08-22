// app/locale/admin/staff/action.ts
"use server";

import { prisma } from "@/server/prisma";
import { getCurrentHospitalId } from "@/server/getCurrentHospitalId";
import { z } from "zod";
import { getViewerContext } from "@/server/getCurrentHospitalId";
import { Prisma, JobRole } from "@/generated/prisma";

/** ===== Types used by the page ===== */
export type StaffItem = {
  id: string;
  name: string; // coerced to string for UI
  departmentId: string | null;
  departmentName: string | null;
  role: "STAFF" | "SCHEDULER";
  staffId: string | null;
  email: string;
  phone: string | null;
  experience: number | null;
  levelId: string | null;
  levelName: string | null;
};

type Option = { id: string; name: string };

/** ===== Fetch list (includes ids for editing) ===== */
export async function fetchStaffList(): Promise<StaffItem[]> {
  const hospitalId = await getCurrentHospitalId();

  const rows = await prisma.staff.findMany({
    where: { hospitalId },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      role: true,
      staffId: true,
      email: true,
      phone: true,
      experience: true,
      departmentId: true,
      levelId: true,
      department: { select: { name: true } },
      level: { select: { name: true } },
    },
  });

  return rows.map((r) => ({
    id: r.id,
    name: r.name ?? "",
    role: r.role,
    staffId: r.staffId,
    email: r.email,
    phone: r.phone,
    experience: r.experience,
    departmentId: r.departmentId,
    departmentName: r.department?.name ?? null,
    levelId: r.levelId,
    levelName: r.level?.name ?? null,
  }));
}

/** ===== Fetch meta (deps + levels) to populate selects while editing ===== */
export async function fetchDepartmentsAndLevels(): Promise<{
  departments: Option[];
  levels: Option[];
}> {
  const hospitalId = await getCurrentHospitalId();
  const [departments, levels] = await Promise.all([
    prisma.department.findMany({
      where: { hospitalId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.level.findMany({
      where: { hospitalId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return { departments, levels };
}

/** ===== Bulk update schema & action ===== */
const UpdateRowSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1, "validation.nameRequired"),
  departmentId: z
    .union([z.string().uuid(), z.literal(""), z.null()])
    .optional(),
  role: z.enum(["STAFF", "SCHEDULER"]),
  staffId: z.string().trim().optional().or(z.literal("")),
  email: z.string().trim().email("validation.emailInvalid"),
  phone: z.string().trim().optional().or(z.literal("")),
  experience: z.coerce
    .number()
    .min(0, "validation.experienceMin")
    .optional()
    .or(z.nan()),
  levelId: z.union([z.string().uuid(), z.literal(""), z.null()]).optional(),
});

const UpdateBulkSchema = z.array(UpdateRowSchema).min(1, "validation.noRows");

export async function updateStaffBulk(rows: unknown) {
  const hospitalId = await getCurrentHospitalId();
  const parsed = UpdateBulkSchema.safeParse(rows);

  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      error: "validation",
      detail: first?.message ?? "Validation failed",
    } as const;
  }

  const toNull = (v?: string | null) => (v && v.length ? v : null);

  try {
    await prisma.$transaction(
      parsed.data.map((r) =>
        prisma.staff.update({
          where: { id: r.id, hospitalId },
          data: {
            name: r.name,
            email: r.email.toLowerCase(),
            role: r.role,
            staffId: toNull(r.staffId ?? null),
            phone: toNull(r.phone ?? null),
            experience: Number.isFinite(r.experience as number)
              ? Number(r.experience)
              : null,
            departmentId: toNull((r.departmentId as string | null) ?? null),
            levelId: toNull((r.levelId as string | null) ?? null),
          },
        })
      )
    );
    return { ok: true } as const;
  } catch (e) {
    return {
      ok: false,
      error: "db_error",
      detail: e instanceof Error ? e.message : "Database error",
    } as const;
  }
}

/** ===== Bulk delete schema & action ===== */
const DeleteIdsSchema = z.array(z.string().uuid()).min(1, "validation.noRows");

export async function deleteStaffBulk(ids: unknown) {
  const hospitalId = await getCurrentHospitalId();
  const parsed = DeleteIdsSchema.safeParse(ids);

  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      error: "validation",
      detail: first?.message ?? "validation.noRows",
    } as const;
  }

  try {
    const res = await prisma.staff.deleteMany({
      where: {
        hospitalId,
        id: { in: parsed.data },
      },
    });
    return { ok: true, count: res.count } as const;
  } catch (e) {
    return {
      ok: false,
      error: "db_error",
      detail: e instanceof Error ? e.message : "Database error",
    } as const;
  }
}

/** ===== Viewer perms ===== */
export async function fetchViewerPerms() {
  const { role } = await getViewerContext();
  return { canInvite: role === "admin" } as const;
}

export async function inviteStaffBulk(staffIds: string[]) {
  const { hospitalId, role } = await getViewerContext();
  if (role !== "admin") {
    return {
      ok: false,
      error: "forbidden",
      detail: "forbidden.invite",
    } as const;
  }

  try {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const staff = await prisma.staff.findMany({
      where: { hospitalId, id: { in: staffIds } },
      select: { id: true, email: true, role: true },
    });

    let created = 0;
    const failed: Array<{
      id: string;
      reason: "noEmail" | "alreadyPending" | "db";
      code?: string;
    }> = [];

    for (const s of staff) {
      try {
        if (!s.email) {
          failed.push({ id: s.id, reason: "noEmail" });
          continue;
        }

        const existing = await prisma.invite.findFirst({
          where: {
            hospitalId,
            staffId: s.id,
            status: "PENDING",
            expiresAt: { gt: now },
          },
          select: { id: true },
        });
        if (existing) {
          failed.push({ id: s.id, reason: "alreadyPending" });
          continue;
        }

        // Map StaffRole -> StaffRole (same enum now)
        const inviteRole: JobRole =
          s.role === JobRole.SCHEDULER ? JobRole.SCHEDULER : JobRole.STAFF;

        await prisma.invite.create({
          data: {
            staffId: s.id,
            email: s.email.toLowerCase(),
            role: inviteRole,
            hospitalId,
            token: crypto.randomUUID(),
            expiresAt,
          },
        });

        created += 1;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError) {
          failed.push({ id: s.id, reason: "db", code: e.code });
        } else {
          failed.push({ id: s.id, reason: "db" });
        }
      }
    }

    return { ok: true, created, failed } as const;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      return {
        ok: false,
        error: "db_error",
        detail: `prisma.${e.code}`,
      } as const;
    }
    return {
      ok: false,
      error: "db_error",
      detail: (e as Error)?.message ?? "db_error",
    } as const;
  }
}
