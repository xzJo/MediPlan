// app/[locale]/admin/staff/_shared/repo.ts

import { prisma } from "@/server/prisma";

export async function getDepartmentsAndLevels(hospitalId: string) {
  console.log("[repo] fetching for hospitalId:", hospitalId);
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
  console.log("[repo] result counts:", {
    departments: departments.length,
    levels: levels.length,
  });
  return { departments, levels };
}
