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

export async function GET() {
  try {
    // Fetch all schedules from the database
    const schedules = await prisma.schedule.findMany();

    // Return the schedules in a JSON response
    return NextResponse.json(schedules);
  } catch (error) {
    // Handle any database or server errors
    console.error("Error fetching schedules:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch schedules" },
      { status: 500 }
    );
  }
}
