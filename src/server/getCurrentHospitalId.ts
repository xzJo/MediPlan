// src/server/getCurrentHospitalId.ts
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

export const runtime = "nodejs";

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
  // Step 1: Read all cookies from the incoming request
  const raw = await cookies();
  const cookieStore = raw as unknown as CookieStoreLike;

  // Step 2: Create a Supabase server client using the request's cookies
  // This allows server-side authentication using the user's Supabase session token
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

  // Step 3: Fetch the currently logged-in Supabase session
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  // Step 4: If no session is found or there is an auth error, throw an error
  if (error || !session?.user) {
    console.error(
      "[auth] notAuthenticated — Supabase could not find/verify sb-*-auth-token. " +
        "Common causes: not calling from a Server Action/Route, missing 'use server', " +
        "different hostname/port vs where you logged in, or middleware stripping cookies."
    );
    throw new Error("notAuthenticated");
  }

  const user = session.user;

  // Step 5: Fetch the user's profile from your database (Prisma)
  // Includes hospitalId (which hospital the user belongs to) and role
  const profile = await prisma.profile.findUnique({
    where: { id: user.id },
    select: { hospitalId: true, role: true },
  });

  // Step 6: Validate the profile
  if (!profile?.hospitalId) throw new Error("hospitalNotFound");
  if (!["admin", "scheduler"].includes(profile.role))
    throw new Error("forbidden");

  // Step 7: Return the hospitalId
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
