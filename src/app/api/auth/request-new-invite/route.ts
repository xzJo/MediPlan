import { NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { sendInviteEmail } from "@/server/email/sendInvite";

export async function POST(req: Request) {
  try {
    const { token } = await req.json();

    if (!token || typeof token !== "string") {
      return NextResponse.json(
        { ok: false, error: "missing_token", detail: "Token is required" },
        { status: 400 }
      );
    }

    // Find the invite
    const invite = await prisma.invite.findUnique({
      where: { token },
      select: {
        staffId: true,
        email: true,
        role: true,
        hospitalId: true,
        hospital: { select: { name: true } },
      },
    });

    if (!invite) {
      return NextResponse.json(
        { ok: false, error: "not_found", detail: "Invalid invite token" },
        { status: 404 }
      );
    }

    // Check if staff exists
    if (!invite.staffId) {
      return NextResponse.json(
        { ok: false, error: "no_staff", detail: "No associated staff found" },
        { status: 400 }
      );
    }

    const staff = await prisma.staff.findUnique({
      where: { id: invite.staffId },
      select: { id: true },
    });

    if (!staff) {
      return NextResponse.json(
        {
          ok: false,
          error: "staff_deleted",
          detail: "Associated staff no longer exists",
        },
        { status: 400 }
      );
    }

    // Create new invite
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const newInvite = await prisma.invite.create({
      data: {
        staffId: invite.staffId,
        email: invite.email,
        role: invite.role,
        hospitalId: invite.hospitalId,
        token: crypto.randomUUID(),
        expiresAt,
      },
      select: { token: true },
    });

    // Send email
    const emailRes = await sendInviteEmail({
      to: invite.email,
      token: newInvite.token,
      hospitalName: invite.hospital?.name ?? "Hospital",
    });

    if (!emailRes.ok) {
      console.error("[request-new-invite] email failed:", emailRes);
      return NextResponse.json(
        {
          ok: false,
          error: "email_failed",
          detail: emailRes.detail || emailRes.error,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[request-new-invite] exception:", e);
    return NextResponse.json(
      { ok: false, error: "server_error", detail: "Internal server error" },
      { status: 500 }
    );
  }
}
