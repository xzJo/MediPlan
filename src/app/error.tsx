"use client";

import { usePathname } from "next/navigation";
import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";
import AuthSideImage from "@/components/AuthSideImage";

type Locale = "en" | "cn";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  const pathname = usePathname() || "/";

  // Log the error for debugging
  useEffect(() => {
    console.error("App Error:", error);
  }, [error]);

  // Detect locale safely
  const detectedLocale: Locale = useMemo(() => {
    const first = pathname.split("/")[1];
    return first === "cn" ? "cn" : "en";
  }, [pathname]);

  const [locale, setLocale] = useState<Locale>(detectedLocale);

  const translations: Record<
    Locale,
    {
      title: string;
      subtitle: string;
      message: string;
      retry: string;
      home: string;
    }
  > = {
    en: {
      title: "Something went wrong",
      subtitle: "An unexpected error occurred while processing your request.",
      message:
        "You can try again, or return to the homepage if the issue continues.",
      retry: "Try Again",
      home: "Go Home",
    },
    cn: {
      title: "发生错误",
      subtitle: "系统在处理您的请求时出现了意外错误。",
      message: "您可以重试，若问题仍然存在请返回首页。",
      retry: "重试",
      home: "返回首页",
    },
  };

  const messages = translations[locale];

  const handleChange = (value: string) => {
    if (value === "en" || value === "cn") setLocale(value);
  };

  const items = [
    { label: "EN", value: "en" },
    { label: "中", value: "cn" },
  ];

  return (
    <main className="antialiased min-h-screen bg-background">
      <div className="grid min-h-screen grid-cols-1 md:grid-cols-2">
        <AuthSideImage />

        <section className="flex items-center justify-center px-4 py-8 sm:px-6 md:border-l md:border-border md:px-8 md:py-10">
          <div className="w-full max-w-md">
            {/* Locale toggle */}
            <div className="flex justify-end mb-4">
              <ToggleGroup.Root
                type="single"
                value={locale}
                onValueChange={handleChange}
                aria-label="Language"
                className="inline-flex items-center rounded-xl bg-muted p-1"
              >
                {items.map((it) => (
                  <ToggleGroup.Item
                    key={it.value}
                    value={it.value}
                    className="px-2 py-1 text-xs rounded-lg transition data-[state=on]:bg-background data-[state=on]:shadow-sm data-[state=on]:font-semibold hover:bg-background/70 focus:outline-none focus:ring-2 focus:ring-ring"
                    aria-label={it.label}
                  >
                    {it.label}
                  </ToggleGroup.Item>
                ))}
              </ToggleGroup.Root>
            </div>

            {/* Heading */}
            <header className="mb-6 sm:mb-8">
              <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
                {messages.title}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {messages.subtitle}
              </p>
            </header>

            {/* Error message box */}
            <div className="flex items-center gap-3 rounded-md border border-border bg-background p-4">
              <AlertTriangle
                className="h-5 w-5 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="text-sm text-muted-foreground">
                {messages.message}
              </p>
            </div>

            {/* Buttons */}
            <div className="mt-6 space-y-3">
              <Button
                className="h-11 w-full bg-primary text-primary-foreground hover:bg-primary/90"
                onClick={() => reset()}
              >
                {messages.retry}
              </Button>

              <Button
                asChild
                variant="outline"
                className="h-11 w-full border-border"
              >
                <Link href={locale === "cn" ? "/cn" : "/en"}>
                  {messages.home}
                </Link>
              </Button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
