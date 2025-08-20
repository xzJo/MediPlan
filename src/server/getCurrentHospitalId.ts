// src/server/getCurrentHospitalId.ts
import { prisma } from "@/server/prisma";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

export async function getCurrentHospitalId() {
  const cookieStore = cookies() as unknown as {
    get: (name: string) => { value?: string } | undefined;
  };

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get: (name) => cookieStore.get(name)?.value,
        set: () => {},
        remove: () => {},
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
  if (!["admin", "scheduler"].includes(profile.role))
    throw new Error("forbidden");

  return profile.hospitalId;
}
