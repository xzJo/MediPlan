// app/[locale]/settings/page.tsx
import type { Metadata } from "next";
import SettingsClient from "./SettingsClient";
import { TopNav } from "@/components/TopNav";

export const metadata: Metadata = {
  title: "Settings",
};

interface Props {
  params: { locale: string };
}

export default async function SettingsPage({ params: { locale } }: Props) {
  return (
    <>
      <TopNav />
      <div className="container mx-auto p-6">
        <SettingsClient locale={locale} />
      </div>
    </>
  );
}
