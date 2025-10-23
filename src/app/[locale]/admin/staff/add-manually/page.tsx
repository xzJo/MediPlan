// app/[locale]/admin/staff/add-manually/page.tsx (Server component)

import React from "react";
import AddManuallyClient from "./AddManuallyClient";
import { fetchDepartmentsAndLevels } from "./action";
import { Locale } from "next-intl";

interface StaffAddPageProps {
  params: { locale?: string } | Promise<{ locale?: string }>;
}

export default async function Page(props: StaffAddPageProps) {
  const resolvedParams = await props.params;
  const locale: Locale = (resolvedParams?.locale as Locale) ?? "cn";

  // Fetch meta on the server so the client receives initial data
  const { departments, levels } = await fetchDepartmentsAndLevels();

  return (
    <AddManuallyClient
      initialDeps={departments}
      initialLevels={levels}
      locale={locale}
    />
  );
}
