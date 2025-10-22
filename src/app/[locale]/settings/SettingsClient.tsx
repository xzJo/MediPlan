// app/[locale]/settings/SettingsClient.tsx
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import LocaleToggle from "@/components/LocaleToggle";
import { supabase } from "@/lib/supabaseClient";
import Loader from "@/components/Loader";
import { useTranslations } from "next-intl";

interface Props {
  locale: string;
}

type Section = "manage" | "general" | "security";

export default function SettingsClient({ locale }: Props) {
  const router = useRouter();
  const t = useTranslations("Settings");

  const [active, setActive] = useState<Section>("general");
  const [loading, setLoading] = useState(false);

  const handleLogout = async () => {
    setLoading(true);
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.error("Logout error:", err);
    } finally {
      router.replace(`/${locale}/login`);
    }
  };

  // Render the active right-hand card
  function renderActiveCard() {
    switch (active) {
      case "general":
        return (
          <Card>
            <CardHeader>
              <CardTitle>{t("language")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <LocaleToggle />
              </div>
            </CardContent>
          </Card>
        );

      case "security":
        return (
          <Card>
            <CardHeader>
              <CardTitle>{t("security")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="flex justify-between">
                  <p>{t("resetPassword")}</p>
                  <Button asChild variant="outline">
                    <Link href={`/${locale}/request-password-reset`}>
                      {t("resetPassword")}
                    </Link>
                  </Button>
                </div>
                <div className="flex justify-between">
                  <p>{t("logout")}</p>
                  <Button variant="outline" onClick={handleLogout}>
                    {t("logout")}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        );

      default:
        return null;
    }
  }

  return (
    <div className="flex flex-col w-full min-h-screen">
      <h1 className="text-xl font-semibold">{t("title")}</h1>

      <div className="grid md:grid-cols-[180px_1fr] lg:grid-cols-[220px_1fr] items-start gap-6 w-full mx-auto mt-4 p-0">
        {/* LEFT NAV */}
        <nav
          className="text-sm text-muted-foreground grid gap-3"
          aria-label={t("sectionsLabel")}
        >
          <button
            type="button"
            onClick={() => setActive("general")}
            className={`text-left px-0 py-1 ${
              active === "general" ? "font-semibold text-foreground" : ""
            }`}
            aria-current={active === "general" ? "true" : undefined}
          >
            {t("general")}
          </button>

          <button
            type="button"
            onClick={() => setActive("security")}
            className={`text-left px-0 py-1 ${
              active === "security" ? "font-semibold text-foreground" : ""
            }`}
            aria-current={active === "security" ? "true" : undefined}
          >
            {t("security")}
          </button>
        </nav>

        {/* RIGHT CONTENT */}
        <div className="grid gap-6">{renderActiveCard()}</div>
      </div>

      {/* Loader overlay */}
      {loading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <Loader />
        </div>
      )}
    </div>
  );
}
