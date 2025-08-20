// src/server/prisma.ts
import { PrismaClient } from "@/generated/prisma";

declare global {
  // prevent multiple instances during hot-reload in dev
  // eslint-disable-next-line no-var
  var prisma: PrismaClient | undefined;
}

export const prisma =
  global.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["query", "warn", "error"]
        : ["error"],
  });

if (process.env.NODE_ENV !== "production") global.prisma = prisma;
