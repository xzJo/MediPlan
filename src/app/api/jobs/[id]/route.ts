// pages/api/jobs/[id]/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/server/prisma";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const job = await prisma.job.findUnique({ where: { id } });
  if (!job) return NextResponse.json({ error: "Not found" }, { status: 404 });

  let result = null;
  try {
    if (job.resultPath) result = JSON.parse(job.resultPath as string);
  } catch {
    result = job.resultPath;
  }

  return NextResponse.json({
    id: job.id,
    status: job.status,
    error: job.error,
    createdAt: job.createdAt,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    result,
  });
}
