// app/api/whoami/route.ts
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";

export async function GET() {
  const raw = await cookies();
  const store = raw as unknown as {
    get: (name: string) => { value?: string } | undefined;
    set?: (name: string, value: string, options?: CookieOptions) => void;
    getAll?: () => Array<{ name: string; value: string }>;
  };

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get: (n) => store.get(n)?.value,
        set: (n, v, o) => store.set?.(n, v, o),
        remove: (n, o) => store.set?.(n, "", { ...o, maxAge: 0 }),
      },
    }
  );

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  let staffId: string | null = null;
  let hospitalId: string | null = null;
  let departmentId: string | null = null;

  try {
    if (user) {
      // Get profile (may contain hospitalId and staffId)
      const profile = await prisma.profile.findUnique({
        where: { id: user.id },
        select: { hospitalId: true, staffId: true },
      });

      hospitalId = profile?.hospitalId ?? null;

      // If profile has staffId, lookup staff directly
      if (profile?.staffId) {
        staffId = profile.staffId;
        const staff = await prisma.staff.findUnique({
          where: { id: profile.staffId },
          select: { departmentId: true },
        });
        departmentId = staff?.departmentId ?? null;
      }

      // Fallback: try to find staff by email (useful if staffId not set)
      if (!departmentId && user.email && hospitalId) {
        const staffByEmail = await prisma.staff.findFirst({
          where: { email: user.email, hospitalId },
          select: { departmentId: true },
        });
        departmentId = staffByEmail?.departmentId ?? null;
      }
    }
  } catch (dbErr) {
    // Log server-side; we still return what we have
    console.error("whoami: db lookup error", dbErr);
  }

  const cookieNames = store.getAll?.()?.map((c) => c.name) ?? [];
  return NextResponse.json({
    user,
    staffId,
    hospitalId,
    departmentId,
    error: error?.message ?? null,
    cookieNames,
  });
}
