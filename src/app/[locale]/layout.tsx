// app/[locale]/layout.tsx
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import ToasterClient from "@/components/ToasterClient";
import ClientLayoutBoundary from "@/app/_components/ClientLayoutBoundary";
import ClearBodyPointerEventsOnRouteChange from "../_components/ClearBodyPointerEventsOnRouteChange";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "MediPlan 美迪班",
  description: "MediPlan 美迪班",
};

export default async function RootLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  // Keep your current Promise typing if the rest of the app expects it
  params: Promise<{ locale: string }>;
}>) {
  // Resolve locale on the server
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  // Make intl output deterministic by sending snapshot messages
  const messages = await getMessages();

  return (
    <html lang={locale} suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <NextIntlClientProvider
          key={locale}
          locale={locale}
          messages={messages}
        >
          <ClientLayoutBoundary>
            <ClearBodyPointerEventsOnRouteChange />
            {children}
            <ToasterClient />
          </ClientLayoutBoundary>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
