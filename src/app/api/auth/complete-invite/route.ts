// app/api/auth/complete-invite/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { createClient } from "@supabase/supabase-js";

// Use the service role key ONLY on the server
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

    if (
      !invite ||
      invite.status !== "PENDING" ||
      invite.expiresAt <= new Date()
    ) {
      return NextResponse.json(
        { error: "invalid_or_expired" },
        { status: 400 }
      );
    }

    // Create user via Supabase Admin
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: invite.email.toLowerCase(),
      password,
      email_confirm: true,
    });
    if (error || !data.user) {
      return NextResponse.json(
        { error: error?.message ?? "create_user_failed" },
        { status: 500 }
      );
    }

    // Create profile (map your enums as needed)
    await prisma.profile.create({
      data: {
        id: data.user.id,
        hospitalId: invite.hospitalId,
        role: "staff", // or "scheduler" if invite.role == "SCHEDULER"
        staffId: invite.staffId ?? null,
      },
    });

    // Mark invite accepted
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
