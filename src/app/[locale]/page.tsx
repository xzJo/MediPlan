// app/[locale]/page.tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import LocaleToggle from "@/components/LocaleToggle";
import AuthSideImage from "@/components/AuthSideImage";

export default function Home() {
  const t = useTranslations("Landing");
  const router = useRouter();

  // const [loadingRegisterAdmin, setLoadingRegisterAdmin] = useState(false);
  const [loadingRegisterScheduler, setLoadingRegisterScheduler] =
    useState(false);
  const [loadingLogin, setLoadingLogin] = useState(false);

  // const handleAdminRegisterClick = () => {
  //   setLoadingRegisterAdmin(true);
  //   router.push("/register-admin");
  // };

  const handleSchedulerRegisterClick = () => {
    setLoadingRegisterScheduler(true);
    router.push("/register-scheduler");
  };

  const handleLoginClick = () => {
    setLoadingLogin(true);
    router.push("/login");
  };

  return (
    <main className="min-h-screen bg-background">
      <div className="grid min-h-screen grid-cols-1 md:grid-cols-2">
        {/* Left side (image) */}
        <AuthSideImage />

        {/* Right side */}
        <section className="flex items-center justify-center px-4 py-0 sm:px-6 md:border-l md:border-border md:px-8 md:py-10">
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
              {/* <Card className="hover:shadow-md transition-shadow">
                <CardHeader>
                  <CardTitle className="text-lg">
                    {t("adminRegisterCard.title")}
                  </CardTitle>
                  <CardDescription>
                    {t("adminRegisterCard.description")}
                  </CardDescription>
                </CardHeader>
                <CardFooter>
                  <Button
                    onClick={handleAdminRegisterClick}
                    className="w-full"
                    aria-label={t("adminRegisterCard.ctaAria")}
                    disabled={loadingRegisterAdmin}
                  >
                    {loadingRegisterAdmin
                      ? t("adminRegisterCard.loadingCta")
                      : t("adminRegisterCard.cta")}
                  </Button>
                </CardFooter>
              </Card> */}

              {/* Register as scheduler */}
              <Card className="hover:shadow-md transition-shadow">
                <CardHeader>
                  <CardTitle className="text-lg">
                    {t("schedulerRegisterCard.title")}
                  </CardTitle>
                  <CardDescription>
                    {t("schedulerRegisterCard.description")}
                  </CardDescription>
                </CardHeader>
                <CardFooter>
                  <Button
                    onClick={handleSchedulerRegisterClick}
                    className="w-full"
                    aria-label={t("schedulerRegisterCard.ctaAria")}
                    disabled={loadingRegisterScheduler}
                  >
                    {loadingRegisterScheduler
                      ? t("schedulerRegisterCard.loadingCta")
                      : t("schedulerRegisterCard.cta")}
                  </Button>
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
                  <Button
                    variant="outline"
                    onClick={handleLoginClick}
                    className="w-full"
                    aria-label={t("loginCard.ctaAria")}
                    disabled={loadingLogin}
                  >
                    {loadingLogin
                      ? t("loginCard.loadingCta")
                      : t("loginCard.cta")}
                  </Button>
                </CardFooter>
              </Card>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
