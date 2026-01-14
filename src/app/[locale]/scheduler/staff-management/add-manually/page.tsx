// app/[locale]/staff-management/add-manually/page.tsx
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

import AddManuallyClient from "./AddManuallyClient";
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

interface PageProps {
  params: Promise<RouteParams>;
  searchParams?: Promise<Record<string, string | string[]>>;
}

function isWritable(
  store: CookieStoreLike
): store is Required<CookieStoreLike> {
  return typeof store.set === "function";
}

export default async function AddStaffManuallyPage({ params }: PageProps) {
  const { locale } = await params;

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
    redirect(`/${locale}/login`);
  }

  const profileData = await prisma.profile.findUnique({
    where: { id: user.id },
    select: {
      hospitalId: true,
      staffId: true,
      role: true,
      staff: {
        select: { departmentId: true },
      },
    },
  });

  if (!profileData?.hospitalId) {
    redirect(`/${locale}/login`);
  }

  const { hospitalId, role: currentRole, staff } = profileData;

  if (currentRole !== AppRole.admin && currentRole !== AppRole.scheduler) {
    redirect(`/${locale}/unauthorized`);
  }

  const [deptList, levelList, staffByEmail] = await Promise.all([
    // A. Departments
    prisma.department.findMany({
      where: { hospitalId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),

    // B. Levels
    prisma.level.findMany({
      where: { hospitalId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),

    // C. Fallback Staff check (Only run if profile isn't linked yet)
    !staff && user.email
      ? prisma.staff.findFirst({
          where: { email: user.email, hospitalId },
          select: { departmentId: true },
        })
      : Promise.resolve(null),
  ]);

  const schedulerDepartmentId =
    currentRole === AppRole.scheduler
      ? staff?.departmentId ?? staffByEmail?.departmentId ?? null
      : null;

  return (
    <AddManuallyClient
      initialDeps={deptList}
      initialLevels={levelList}
      currentRole={currentRole}
      schedulerDepartmentId={schedulerDepartmentId}
    />
  );
}
