"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import Image from "next/image";
import LocaleToggle from "@/components/LocaleToggle";
import { Link } from "@/i18n/navigation";

export default function Home() {
  const t = useTranslations("Landing");
  return (
    <main className="min-h-screen bg-background">
      {/* Responsive layout:
          - Mobile: image hero on top, form below
          - md+: image fills left column, form on right with divider */}
      <div className="grid min-h-screen grid-cols-1 md:grid-cols-2">
        <div className="relative h-56 sm:h-72 md:h-auto md:min-h-screen">
          <Image
            src="/images/auth-side.png"
            alt="Stethoscope with a red heart on white background"
            fill
            priority
            className="object-cover"
            sizes="(min-width: 768px) 50vw, 100vw"
          />
        </div>

        <section className="flex items-center justify-center px-4 py-8 sm:px-6 md:border-l md:border-border md:px-8 md:py-10">
          <div className="w-full max-w-md">
            {/* language switcher */}
            <div className="flex justify-end mb-4">
              <LocaleToggle />
            </div>

            {/* heading */}
            <header className="mb-6 sm:mb-8">
              <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
                {t("title")}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {t("subtitle")}
              </p>
            </header>

            {/* CTAs */}
            <div className="grid gap-4">
              {/* Register as admin */}
              <Card className="hover:shadow-md transition-shadow">
                <CardHeader>
                  <CardTitle className="text-lg">
                    {t("registerCard.title")}
                  </CardTitle>
                  <CardDescription>
                    {t("registerCard.description")}
                  </CardDescription>
                </CardHeader>
                <CardFooter>
                  <Link href="/register-admin" className="w-full">
                    <Button
                      className="w-full"
                      aria-label={t("registerCard.ctaAria")}
                    >
                      {t("registerCard.cta")}
                    </Button>
                  </Link>
                </CardFooter>
              </Card>

              {/* Log in */}
              <Card className="hover:shadow-md transition-shadow">
                <CardHeader>
                  <CardTitle className="text-lg">
                    {t("loginCard.title")}
                  </CardTitle>
                  <CardDescription>
                    {t("loginCard.description")}
                  </CardDescription>
                </CardHeader>
                <CardFooter>
                  <Link href="/login" className="w-full">
                    <Button
                      variant="outline"
                      className="w-full"
                      aria-label={t("loginCard.ctaAria")}
                    >
                      {t("loginCard.cta")}
                    </Button>
                  </Link>
                </CardFooter>
              </Card>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
