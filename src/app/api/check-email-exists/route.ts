import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  const { email } = (await req.json()) as { email: string };

  if (!email) {
    return NextResponse.json(
      { ok: false, error: "invalid_request" },
      { status: 400 }
    );
  }

  const staff = await prisma.staff.findFirst({ where: { email } });

  return NextResponse.json({ exists: !!staff });
}
