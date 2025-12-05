// app/[locale]/accept-invite/actions.ts
("use server");

import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import {
  createClient as createAdmin,
  type SupabaseClient,
} from "@supabase/supabase-js";
import type { AppRole, JobRole } from "@/generated/prisma";

export const runtime = "nodejs";

function jobToApp(role: JobRole): AppRole {
  return role === "SCHEDULER" ? "scheduler" : "staff";
}

// Minimal structural cookie store typing to placate Next 15 variations
type CookieValue = { value?: string } | undefined;
type CookieStoreLike = {
  get: (name: string) => CookieValue;
  set?: (name: string, value: string, options?: CookieOptions) => void;
};
function isWritable(
  store: CookieStoreLike
): store is Required<CookieStoreLike> {
  return typeof store.set === "function";
}

const getSupabaseServer = async () => {
  const store = (await cookies()) as unknown as CookieStoreLike;

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get: (name) => store.get(name)?.value,
        set: (name, value, options) => {
          if (isWritable(store)) store.set(name, value, options);
        },
        remove: (name, options) => {
          if (isWritable(store)) store.set(name, "", { ...options, maxAge: 0 });
        },
      },
    }
  );
};

const supabaseAdmin = createAdmin(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function loadInvite(token: string) {
  const inv = await prisma.invite.findUnique({
    where: { token },
    select: {
      id: true,
      email: true,
      role: true,
      hospitalId: true,
      staffId: true,
      status: true,
      expiresAt: true,
      hospital: { select: { name: true } },
    },
  });

  if (!inv || inv.status !== "PENDING" || inv.expiresAt <= new Date()) {
    return { ok: false, error: "invalid_or_expired" } as const;
  }

  return {
    ok: true,
    invite: {
      email: inv.email,
      role: inv.role,
      hospitalName: inv.hospital?.name ?? "Hospital",
    },
  } as const;
}

export async function acceptInvite({
  token,
  password,
  name,
}: {
  token: string;
  password: string;
  name?: string;
}) {
  const inv = await prisma.invite.findUnique({
    where: { token },
    select: {
      id: true,
      email: true,
      role: true,
      hospitalId: true,
      staffId: true,
      status: true,
      expiresAt: true,
    },
  });

  if (!inv || inv.status !== "PENDING" || inv.expiresAt <= new Date()) {
    return { ok: false, error: "invalid_or_expired" } as const;
  }

  const email = inv.email.toLowerCase();

  // 1) Create (and confirm) the user via Admin API.
  const created = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: name ? { name } : undefined,
  });

  // If hard error that isn't "already exists", bail.
  if (created.error && !/registered|exists/i.test(created.error.message)) {
    return { ok: false, error: "admin_create_failed" } as const;
  }

  // 2) Create a session (sets sb-* cookies via our SSR cookie bridge)
  const supabase = await getSupabaseServer();
  const signedIn = await supabase.auth.signInWithPassword({ email, password });
  if (signedIn.error) {
    return { ok: false, error: "sign_in_failed" } as const;
  }

  // 3) Upsert Profile (link Staff if present) and map role
  await prisma.profile.upsert({
    where: { id: signedIn.data.user.id },
    create: {
      id: signedIn.data.user.id,
      hospitalId: inv.hospitalId,
      role: jobToApp(inv.role),
      staffId: inv.staffId ?? undefined,
      name: name ?? undefined,
    },
    update: {
      hospitalId: inv.hospitalId,
      role: jobToApp(inv.role),
      staffId: inv.staffId ?? undefined,
      name: name ?? undefined,
    },
  });

  // 4) Mark invite accepted
  await prisma.invite.update({
    where: { id: inv.id },
    data: { status: "ACCEPTED", acceptedAt: new Date() },
  });

  return { ok: true } as const;
}
