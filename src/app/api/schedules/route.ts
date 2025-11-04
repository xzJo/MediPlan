// mediplan/mediplan/src/app/api/schedules/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { hospitalId, departmentId, name, startDate, endDate, createdBy } =
    body;

  if (!hospitalId || !departmentId || !startDate || !endDate)
    return NextResponse.json(
      { success: false, error: "Missing required fields" },
      { status: 400 }
    );

  const schedule = await prisma.schedule.create({
    data: {
      hospitalId,
      departmentId,
      name,
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      createdBy,
    },
  });

  return NextResponse.json({ success: true, data: schedule });
}
