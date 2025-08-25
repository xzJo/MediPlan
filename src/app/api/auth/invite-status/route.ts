// app/api/auth/invite-status/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/server/prisma";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get("token")?.trim();

  if (!token) {
    return NextResponse.json(
      {
        ok: false,
        error: "missing_token",
        detail: "Invite token is required.",
      },
      { status: 400 }
    );
  }

  // Helpful server-side log while debugging
  console.log("[invite-status] token =", token);

  // First, find the invite by unique token
  const inv = await prisma.invite.findUnique({
    where: { token },
    select: {
      email: true,
      role: true,
      status: true,
      expiresAt: true,
      hospital: { select: { name: true } },
    },
  });

  if (!inv) {
    console.log("[invite-status] not found token =", token);
    return NextResponse.json(
      { ok: false, error: "not_found", detail: "Invalid invite token." },
      { status: 404 }
    );
  }

  // If found, report specific state
  const now = new Date();
  if (inv.expiresAt <= now) {
    return NextResponse.json(
      { ok: false, error: "expired", detail: "Invite has expired." },
      { status: 410 }
    );
  }

  // Return status; client handles non-PENDING with a friendly message
  return NextResponse.json({
    ok: true,
    status: inv.status, // "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED"
    email: inv.email,
    role: inv.role, // "STAFF" | "SCHEDULER"
    hospitalName: inv.hospital?.name ?? "Hospital",
    expiresAt: inv.expiresAt.toISOString(),
  });
}
