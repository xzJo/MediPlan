import { NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { createClient } from "@supabase/supabase-js";

// Server-only admin client
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: Request) {
  try {
    const { token, password } = await req.json();

    if (!token || !password) {
      return NextResponse.json({ error: "bad_request" }, { status: 400 });
    }

    const invite = await prisma.invite.findUnique({
      where: { token },
      include: { staff: true },
    });
    if (!invite) {
      return NextResponse.json(
        { error: "invalid_or_expired" },
        { status: 404 }
      );
    }

    const now = new Date();
    if (invite.status === "ACCEPTED") {
      // Already used once → direct to login
      return NextResponse.json({ error: "already_accepted" }, { status: 409 });
    }
    if (invite.expiresAt <= now || invite.status !== "PENDING") {
      return NextResponse.json(
        { error: "invalid_or_expired" },
        { status: 400 }
      );
    }

    // Try to create the user
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: invite.email.toLowerCase(),
      password,
      email_confirm: true,
    });

    if (error) {
      // Supabase returns a conflict/422-ish error when email already exists
      const msg = (error.message || "").toLowerCase();
      if (
        msg.includes("already") ||
        msg.includes("exists") ||
        msg.includes("registered")
      ) {
        // User already has an account → don't let them reset via invite again
        return NextResponse.json(
          { error: "already_registered" },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: "create_user_failed" },
        { status: 500 }
      );
    }

    const userId = data.user?.id;
    if (!userId) {
      return NextResponse.json(
        { error: "create_user_failed" },
        { status: 500 }
      );
    }

    // Map invite.role ("STAFF" | "SCHEDULER") -> your Profile enum ("staff" | "scheduler")
    const profileRole = invite.role === "SCHEDULER" ? "scheduler" : "staff";

    // Create profile
    await prisma.profile.create({
      data: {
        id: userId,
        hospitalId: invite.hospitalId,
        role: profileRole, // AppRole
        staffId: invite.staffId ?? null,
      },
    });

    // Mark invite as accepted
    await prisma.invite.update({
      where: { token },
      data: { status: "ACCEPTED", acceptedAt: new Date() },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
