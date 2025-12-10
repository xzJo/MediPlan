// app/locale/staff-management/actions.ts
"use server";

import { prisma } from "@/server/prisma";
import { z } from "zod";
import { getViewerContext } from "@/server/getCurrentHospitalId";
import { Prisma, JobRole } from "@/generated/prisma";
import { getLocale } from "next-intl/server";
import { getCurrentHospitalId } from "@/server/getCurrentHospitalId";
import { sendInviteEmail } from "@/server/email/sendInvite";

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
// app/[locale]/staff-management/actions.ts
/** ===== Fetch list (includes ids for editing) ===== */
export async function fetchStaffList(): Promise<StaffItem[]> {
  // use viewer context instead of just hospital id
  const { hospitalId, staffId: viewerStaffId } = await getViewerContext();

  const rows = await prisma.staff.findMany({
    where: {
      hospitalId,
      // if we know the viewer's staffId, exclude it
      ...(viewerStaffId ? { id: { not: viewerStaffId } } : {}),
    },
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
      invites: {
        orderBy: { expiresAt: "desc" },
        take: 1,
        select: { status: true },
      },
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
    latestInviteStatus: r.invites[0]?.status ?? null,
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

/** ===== Viewer perms ===== */
export async function fetchViewerPerms() {
  const { role } = await getViewerContext();
  return { canInvite: role === "admin" || role === "scheduler" } as const;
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

  const staffIds = parsed.data;

  try {
    const result = await prisma.$transaction(async (tx) => {
      // 1) Delete unavailabilities for these staff
      await tx.unavailability.deleteMany({
        where: {
          hospitalId,
          staffId: { in: staffIds },
        },
      });

      // 2) Delete assignments for these staff
      await tx.assignment.deleteMany({
        where: {
          hospitalId,
          staffId: { in: staffIds },
        },
      });

      // 3) Delete leave requests for these staff
      await tx.leaveRequest.deleteMany({
        where: {
          hospitalId,
          staffId: { in: staffIds },
        },
      });

      // 4) Detach profiles (keep profile row, just null the link)
      await tx.profile.updateMany({
        where: {
          staffId: { in: staffIds },
        },
        data: {
          staffId: null,
        },
      });

      // 5) Finally delete staff rows
      const res = await tx.staff.deleteMany({
        where: {
          hospitalId,
          id: { in: staffIds },
        },
      });

      // NOTE: Invites are handled by ON DELETE CASCADE on Invite.staff relation

      return res; // { count: number }
    });

    return { ok: true, count: result.count } as const;
  } catch (e) {
    return {
      ok: false,
      error: "db_error",
      detail: e instanceof Error ? e.message : "Database error",
    } as const;
  }
}

function mapStaffRoleToInvite(role: "STAFF" | "SCHEDULER"): JobRole {
  return role === "SCHEDULER" ? "SCHEDULER" : "STAFF";
}

export async function inviteStaffBulk(staffIds: string[]) {
  const { hospitalId, role: viewerRole } = await getViewerContext();
  const locale = (await getLocale().catch(() => "en")) ?? "en";
  if (viewerRole === "staff") {
    return {
      ok: false,
      error: "forbidden",
      detail: "forbidden.invite",
    } as const;
  }

  try {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const [staff, hospital] = await Promise.all([
      prisma.staff.findMany({
        where: { hospitalId, id: { in: staffIds } },
        select: { id: true, email: true, role: true },
      }),
      prisma.hospital.findUnique({
        where: { id: hospitalId },
        select: { name: true },
      }),
    ]);

    let created = 0;
    const failed: Array<{
      id: string;
      reason: "noEmail" | "alreadyPending" | "email" | "db";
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

        const invite = await prisma.invite.create({
          data: {
            staffId: s.id,
            email: s.email.toLowerCase(),
            role: mapStaffRoleToInvite(s.role),
            hospitalId,
            token: crypto.randomUUID(),
            expiresAt,
          },
          select: { token: true },
        });

        const sendRes = await sendInviteEmail({
          to: s.email.toLowerCase(),
          token: invite.token,
          hospitalName: hospital?.name ?? "Hospital",
          locale,
        });

        if (!sendRes.ok) {
          console.error("[invite] email send failed:", sendRes);
          failed.push({
            id: s.id,
            reason: "email",
            code: sendRes.detail || sendRes.error,
          });
          // optional: rollback the invite if email failed
          // await prisma.invite.delete({ where: { token: invite.token } });
          continue;
        }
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
    return {
      ok: false,
      error: "db_error",
      detail: (e as Error)?.message ?? "db_error",
    } as const;
  }
}
