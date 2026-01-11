// app/[locale]/staff-management/_shared/repo.ts

import { prisma } from "@/server/prisma";

export async function getDepartmentsAndLevels(hospitalId: string) {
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
