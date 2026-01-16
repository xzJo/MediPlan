// app/api/staff/route.ts
import { NextRequest, NextResponse } from "next/server";
import { getUser } from "@/lib/get-user";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    // 1. Verify authentication
    const userData = await getUser();
    if (!userData?.profile?.hospitalId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { hospitalId } = userData.profile;

    // 2. Fetch staff data
    const staffRaw = await prisma.staff.findMany({
      where: {
        hospitalId,
        role: "STAFF",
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
        department: {
          select: { name: true },
        },
        level: {
          select: { name: true },
        },
        invites: {
          orderBy: { expiresAt: "desc" },
          take: 1,
          select: { status: true },
        },
      },
    });

    // 3. Transform data
    const staff = staffRaw.map((person) => ({
      id: person.id,
      name: person.name,
      role: person.role,
      staffId: person.staffId,
      email: person.email,
      phone: person.phone,
      experience: person.experience,
      departmentId: person.departmentId,
      levelId: person.levelId,
      departmentName: person.department?.name || null,
      levelName: person.level?.name || null,
      latestInviteStatus: person.invites[0]?.status || null,
    }));

    // 4. Return data
    return NextResponse.json(staff);
  } catch (error) {
    console.error("Error fetching staff:", error);
    return NextResponse.json(
      { error: "Failed to fetch staff" },
      { status: 500 }
    );
  }
}
