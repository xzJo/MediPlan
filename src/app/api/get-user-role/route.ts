// app/api/get-user-role/route.ts
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const { userId } = await req.json();

  try {
    const profile = await prisma.profile.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (!profile) {
      return NextResponse.json(
        {
          ok: false,
          error: "profile_not_found",
          detail: "No profile exists for the given userId.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, role: profile.role }, { status: 200 });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      {
        ok: false,
        error: "server_error",
        detail: "Unexpected error while fetching user role.",
      },
      { status: 500 }
    );
  }
}
