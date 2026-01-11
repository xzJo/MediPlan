// app/[locale]/staff-management/page.tsx
import { Locale } from "next-intl";
import { StaffListClient } from "./StaffListClient";
import { fetchDepartmentsAndLevels, fetchViewerPerms } from "./actions";
import { getTranslations } from "next-intl/server";

interface StaffListPageProps {
  params?: Promise<{ locale: string }>;
}

export const revalidate = 300;

export default async function StaffListPage({ params }: StaffListPageProps) {
  const resolvedParams = await (params ??
    Promise.resolve({} as { locale?: string }));
  const locale: Locale = (resolvedParams?.locale as Locale) ?? "cn";
  const t = await getTranslations("StaffList");

  try {
    // Fetch all initial data in parallel
    const [meta, perms] = await Promise.all([
      fetchDepartmentsAndLevels(),
      fetchViewerPerms(),
    ]);

    return (
      <StaffListClient
        initialDepartments={meta.departments}
        initialLevels={meta.levels}
        initialCanInvite={perms.canInvite}
        locale={locale}
      />
    );
  } catch (error) {
    // Handle server-side fetch errors
    console.error("Failed to load staff data:", error);
    return <div className="p-4 text-red-600">{t("loadFailed")}</div>;
  }
}
