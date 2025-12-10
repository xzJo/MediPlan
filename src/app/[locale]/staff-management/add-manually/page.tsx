// app/[locale]/staff-management/add-manually/page.tsx
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

import AddManuallyClient from "@/app/[locale]/staff-management/add-manually/AddManuallyClient";
import { prisma } from "@/lib/prisma";
import { AppRole } from "@/generated/prisma";

export const runtime = "nodejs";

type RouteParams = {
  locale: string;
};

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

interface PageProps {
  params: Promise<RouteParams>;
  // Optional but matches generated type shape; we don't use it
  searchParams?: Promise<Record<string, string | string[]>>;
}

export default async function AddStaffManuallyPage({ params }: PageProps) {
  const { locale } = await params; // <-- await the params

  // 1) Build a Supabase client with the current request cookies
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
  } = await supabase.auth.getUser();

  if (!user) {
    console.log("no user, redirect to login");
    redirect(`/${locale}/login`);
  }

  const profile = await prisma.profile.findUnique({
    where: { id: user.id },
    select: {
      hospitalId: true,
      staffId: true,
      role: true,
    },
  });

  if (!profile?.hospitalId) {
    console.log("no hospitalId, redirect to login");
    redirect(`/${locale}/login`);
  }

  const hospitalId = profile.hospitalId;
  const currentRole = profile.role;

  if (currentRole !== AppRole.admin && currentRole !== AppRole.scheduler) {
    redirect(`/${locale}/unauthorized`);
  }

  let departmentId: string | null = null;

  if (profile.staffId) {
    const staff = await prisma.staff.findUnique({
      where: { id: profile.staffId },
      select: { departmentId: true },
    });
    departmentId = staff?.departmentId ?? null;
  }

  if (!departmentId && user.email) {
    const staffByEmail = await prisma.staff.findFirst({
      where: {
        email: user.email,
        hospitalId,
      },
      select: { departmentId: true },
    });
    departmentId = staffByEmail?.departmentId ?? null;
  }

  const [departments, levels] = await Promise.all([
    prisma.department.findMany({
      where: { hospitalId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.level.findMany({
      where: { hospitalId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const schedulerDepartmentId =
    currentRole === AppRole.scheduler ? departmentId : null;

  return (
    <AddManuallyClient
      initialDeps={departments}
      initialLevels={levels}
      currentRole={currentRole}
      schedulerDepartmentId={schedulerDepartmentId}
    />
  );
}
