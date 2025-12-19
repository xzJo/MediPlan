// src/lib/auth/getUserScope.ts
import { prisma } from "@/server/prisma";

export async function getUserScope(userId: string) {
  return prisma.profile.findUnique({
    where: { id: userId },
    select: {
      role: true,
      hospitalId: true,
      staff: {
        select: {
          departmentId: true,
        },
      },
    },
  });
}
