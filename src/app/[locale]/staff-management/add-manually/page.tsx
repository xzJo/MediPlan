// app/[locale]/staff-management/add-manually/page.tsx
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

import AddManuallyClient from "@/app/[locale]/staff-management/add-manually/AddManuallyClient";
import { prisma } from "@/lib/prisma";
import { AppRole } from "@/generated/prisma";

type PageParams = {
  params: {
    locale: string;
  };
};

type CookieStoreLike = {
  get: (name: string) => { value?: string } | undefined;
  set?: (name: string, value: string, options?: CookieOptions) => void;
};

function isWritable(
  store: CookieStoreLike
): store is Required<CookieStoreLike> {
  return typeof store.set === "function";
}

export default async function AddStaffManuallyPage({ params }: PageParams) {
  const { locale } = params;

  // 1) Build a Supabase client with the current request cookies
  const raw = await cookies();
  const store = raw as unknown as CookieStoreLike;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get: (n) => store.get(n)?.value,
        set: (n, v, o) => {
          if (isWritable(store)) store.set(n, v, o);
        },
        remove: (n, o) => {
          if (isWritable(store)) store.set(n, "", { ...o, maxAge: 0 });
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

  // 2) Get profile (role + hospitalId + staffId)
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

  // 3) Only admin and scheduler may access this page
  if (currentRole !== AppRole.admin && currentRole !== AppRole.scheduler) {
    redirect(`/${locale}/unauthorized`);
  }

  // 4) Resolve departmentId for scheduler (similar to whoami)
  let departmentId: string | null = null;

  if (profile.staffId) {
    const staff = await prisma.staff.findUnique({
      where: { id: profile.staffId },
      select: { departmentId: true },
    });
    departmentId = staff?.departmentId ?? null;
  }

  // Fallback: find staff by email if no staffId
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

  // 5) Load departments + levels for this hospital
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

  // 6) For schedulers, default department to their own
  const schedulerDepartmentId =
    currentRole === AppRole.scheduler ? departmentId : null;

  return (
    <AddManuallyClient
      initialDeps={departments}
      initialLevels={levels}
      locale={locale}
      currentRole={currentRole}
      schedulerDepartmentId={schedulerDepartmentId}
    />
  );
}
