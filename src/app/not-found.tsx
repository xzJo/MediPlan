"use client";

import { usePathname } from "next/navigation";
import { useState, useMemo } from "react";
import Link from "next/link";
import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";
import AuthSideImage from "@/components/AuthSideImage";
import "./[locale]/globals.css";
import { Geist, Geist_Mono } from "next/font/google";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

type Locale = "en" | "cn";

export default function NotFoundPage() {
  const pathname = usePathname() || "/";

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
      cta: string;
    }
  > = {
    en: {
      title: "Page not found",
      subtitle: "The page you’re looking for doesn’t exist or has been moved.",
      message: "Please check the URL or return to the homepage.",
      cta: "Go Home",
    },
    cn: {
      title: "找不到页面",
      subtitle: "您要访问的页面不存在或已被移动。",
      message: "请检查网址或返回首页。",
      cta: "返回首页",
    },
  };

  const messages = translations[locale];

  // handle locale change
  const handleChange = (value: string) => {
    if (value === "en" || value === "cn") {
      setLocale(value);
    }
  };

  // items for toggle
  const items = [
    { label: "EN", value: "en" },
    { label: "中", value: "cn" },
  ];

  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <body className="antialiased min-h-screen bg-background">
        <main className="min-h-screen bg-background">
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

                {/* Message box */}
                <div className="flex items-center gap-3 rounded-md border border-border bg-background p-4">
                  <AlertTriangle
                    className="h-5 w-5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <p className="text-sm text-muted-foreground">
                    {messages.message}
                  </p>
                </div>

                {/* CTA button */}
                <div className="mt-6">
                  <Button
                    asChild
                    className="h-11 w-full bg-primary text-primary-foreground hover:bg-primary/90"
                  >
                    <Link href={locale === "cn" ? "/cn" : "/en"}>
                      {messages.cta}
                    </Link>
                  </Button>
                </div>
              </div>
            </section>
          </div>
        </main>
      </body>
    </html>
  );
}
