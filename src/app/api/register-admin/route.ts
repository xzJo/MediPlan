// app/api/register-admin/route.ts
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

import { prisma } from "@/lib/prisma";
// Prisma enums are generated to your configured output (../src/generated/prisma)
import { AppRole } from "@/generated/prisma";

type RegisterAdminBody = {
  email: string;
  password: string;
  hospitalName: string;
  hospitalAddress?: string | null;
};

// Minimal structural typing for the cookie store to keep TS happy across Next versions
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

export async function POST(req: Request) {
  const body = (await req.json()) as Partial<RegisterAdminBody>;
  const { email, password, hospitalName, hospitalAddress } = body;

  if (!email || !password || !hospitalName) {
    return NextResponse.json(
      {
        ok: false,
        error: "invalid_request",
        detail: "email, password and hospitalName are required.",
      },
      { status: 400 }
    );
  }

  // In Next 15 server contexts, cookies() can be Promise-like, so await it
  const raw = await cookies();
  const cookieStore = raw as unknown as CookieStoreLike;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options?: CookieOptions) {
          if (isWritable(cookieStore)) cookieStore.set(name, value, options);
        },
        remove(name: string, options?: CookieOptions) {
          if (isWritable(cookieStore))
            cookieStore.set(name, "", { ...options, maxAge: 0 });
        },
      },
    }
  );

  // 1) Sign the admin up in Supabase Auth
  const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/login`,
    },
  });

  if (signUpError || !signUpData?.user) {
    return NextResponse.json(
      {
        ok: false,
        error: "sign_up_failed",
        detail: signUpError?.message ?? "Sign up failed",
      },
      { status: 400 }
    );
  }

  const userId = signUpData.user.id;

  // 2) Create Hospital + Profile in a transaction
  try {
    const result = await prisma.$transaction(async (tx) => {
      const hospital = await tx.hospital.create({
        data: {
          name: hospitalName,
          address: hospitalAddress ?? null,
        },
        select: { id: true, name: true, address: true, createdAt: true },
      });

      const profile = await tx.profile.create({
        data: {
          id: userId,
          hospitalId: hospital.id,
          role: AppRole.admin, // <- your renamed app-level role enum
        },
        select: { id: true, role: true, hospitalId: true, createdAt: true },
      });

      return { hospital, profile };
    });

    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (e: unknown) {
    const detail =
      e instanceof Error ? e.message : "Database error creating admin profile";
    return NextResponse.json(
      { ok: false, error: "db_error", detail },
      { status: 500 }
    );
  }
}
