// app/(app)/[locale]/settings/page.tsx
"use client";

import { useTranslations, useLocale } from "next-intl";
import Link from "next/link";
import { TopNav } from "@/components/TopNav";

export default function SettingsPage() {
  const locale = useLocale();
  const t = useTranslations("Settings");

  return (
    <>
      <TopNav />
      <div className="p-6 ">
        <p className="text-sm text-muted-foreground">
          <Link
            href={`/${locale}/request-password-reset`}
            className="text-primary hover:underline"
          >
            {t("resetPassword")}
          </Link>
        </p>
      </div>
    </>
  );
}
