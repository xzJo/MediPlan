// app/[locale]/settings/page.tsx
import type { Metadata } from "next";
import SettingsClient from "./SettingsClient";
import { TopNav } from "@/components/TopNav";

export const metadata: Metadata = {
  title: "Settings",
};

interface Props {
  params?: Promise<{ locale: string }>;
}

export default async function SettingsPage({ params }: Props) {
  const resolvedParams = await (params ??
    Promise.resolve({} as { locale?: string }));
  const locale = (resolvedParams?.locale as string) ?? "cn";

  return (
    <>
      <TopNav />
      <div className="container mx-auto p-6">
        <SettingsClient locale={locale} />
      </div>
    </>
  );
}
