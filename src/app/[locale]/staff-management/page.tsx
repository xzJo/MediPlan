// app/[locale]/staff-management/page.tsx
import { Locale } from "next-intl";
import { StaffListClient } from "./StaffListClient";
import {
  fetchStaffList,
  fetchDepartmentsAndLevels,
  fetchViewerPerms,
} from "./actions";
import { StaffItem, Option } from "./types";
import { getTranslations } from "next-intl/server";

interface StaffListPageProps {
  params?: Promise<{ locale: string }>;
}

export default async function StaffListPage({ params }: StaffListPageProps) {
  const resolvedParams = await (params ??
    Promise.resolve({} as { locale?: string }));
  const locale: Locale = (resolvedParams?.locale as Locale) ?? "cn";
  const t = await getTranslations("StaffList");

  try {
    // Fetch all initial data in parallel
    const [staffList, meta, perms] = await Promise.all([
      fetchStaffList(),
      fetchDepartmentsAndLevels(),
      fetchViewerPerms(),
    ]);

    const departments: Option[] = meta.departments;
    const levels: Option[] = meta.levels;

    return (
      <StaffListClient
        initialItems={staffList as StaffItem[]}
        initialDepartments={departments}
        initialLevels={levels}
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
