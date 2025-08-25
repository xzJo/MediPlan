// src/server/getCurrentHospitalId.ts
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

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

export async function getCurrentHospitalId() {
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

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    console.error(
      "[auth] notAuthenticated — Supabase could not find/verify sb-*-auth-token. " +
        "Common causes: not calling from a Server Action/Route, missing 'use server', " +
        "different hostname/port vs where you logged in, or middleware stripping cookies."
    );
    throw new Error("notAuthenticated");
  }

  const profile = await prisma.profile.findUnique({
    where: { id: user.id },
    select: { hospitalId: true, role: true },
  });

  if (!profile?.hospitalId) throw new Error("hospitalNotFound");
  if (!["admin", "scheduler"].includes(profile.role))
    throw new Error("forbidden");

  return profile.hospitalId;
}

export async function getViewerContext() {
  const raw = await cookies();
  const cookieStore = raw as unknown as {
    get: (name: string) => { value?: string } | undefined;
    set?: (name: string, value: string, options?: CookieOptions) => void;
  };

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get: (name) => cookieStore.get(name)?.value,
        set: (name, value, options) => cookieStore.set?.(name, value, options),
        remove: (name, options) =>
          cookieStore.set?.(name, "", { ...options, maxAge: 0 }),
      },
    }
  );

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) throw new Error("notAuthenticated");

  const profile = await prisma.profile.findUnique({
    where: { id: user.id },
    select: { hospitalId: true, role: true },
  });
  if (!profile?.hospitalId) throw new Error("hospitalNotFound");

  // return both
  return {
    hospitalId: profile.hospitalId,
    role: profile.role as "admin" | "scheduler" | "staff",
  };
}
