// src/server/getCurrentHospitalId.ts
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

// Minimal structural typing; no Next-internal types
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

/** TEMP: helpful when debugging auth issues */
function dumpCookieNames(store: CookieStoreLike) {
  try {
    // @ts-expect-error: getAll exists at runtime in both RSC & actions
    const names = store.getAll?.().map((c: unknown) => c?.name) ?? [];
    console.log("[auth] cookie names:", names);
  } catch {
    /* ignore */
  }
}

export async function getCurrentHospitalId() {
  // In Server Actions on Next 15 this is async; in RSC it’s sync but await works either way
  const raw = await cookies();
  const cookieStore = raw as unknown as CookieStoreLike;

  // (Optional) dump cookie names so you can see if sb-*-auth-token is present
  dumpCookieNames(cookieStore);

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
    // Print a very explicit hint once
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
