// app/[locale]/unauthorized/page.tsx

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";
import AuthSideImage from "@/components/AuthSideImage";
import LocaleToggle from "@/components/LocaleToggle";
import { useTranslations } from "next-intl";

export default function UnauthorizedPage() {
  const t = useTranslations("Unauthorized");

  return (
    <main className="min-h-screen bg-background">
      <div className="grid min-h-screen grid-cols-1 md:grid-cols-2">
        <AuthSideImage />

        <section className="flex items-center justify-center px-4 py-8 sm:px-6 md:border-l md:border-border md:px-8 md:py-10">
          <div className="w-full max-w-md">
            <div className="flex justify-end mb-4">
              <LocaleToggle />
            </div>

            <header className="mb-6 sm:mb-8">
              <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
                {t("title")}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {t("message")}
              </p>
            </header>

            <div className="flex items-center gap-3 rounded-md border border-border bg-background p-4">
              <AlertTriangle
                className="h-5 w-5 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="text-sm text-muted-foreground">
                {t("instruction")}
              </p>
            </div>

            <div className="mt-6">
              <Button
                asChild
                className="h-11 w-full bg-primary text-primary-foreground hover:bg-primary/90"
              >
                <Link href="/login">{t("button")}</Link>
              </Button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
