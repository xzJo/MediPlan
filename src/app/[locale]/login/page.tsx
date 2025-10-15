// app/[locale]/login/page.tsx
"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertCircle, Eye, EyeOff } from "lucide-react";
import Image from "next/image";
import LocaleToggle from "@/components/LocaleToggle";
import Link from "next/link";
import BackButton from "@/components/BackButton";
import type { AppError } from "@/types/error";
import { fromSupabase, fromApi } from "@/lib/error-map";
import ErrorText from "@/components/ErrorText";

export default function LoginPage() {
  const t = useTranslations("Login");
  const locale = useLocale();
  const router = useRouter();

  const [form, setForm] = useState({ email: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [showPwd, setShowPwd] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleLogin = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLoading(true);
    setError(null);

    const { data, error: sbError } = await supabase.auth.signInWithPassword({
      email: form.email,
      password: form.password,
    });

    if (sbError || !data.user) {
      setLoading(false);
      setError(fromSupabase(sbError));
      return;
    }

    // Call API to get role
    const res = await fetch("/api/get-user-role", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: data.user.id }),
    });

    const json = await res.json();
    setLoading(false);

    if (!res.ok) {
      setError(fromApi(json));
      return;
    }

    // 3) Route by role (fallback to an i18n error if unknown)
    switch (json.role) {
      case "admin":
        router.push("/admin");
        break;
      case "scheduler":
        router.push("/scheduler");
        break;
      case "staff":
        router.push("/staff");
        break;
      default:
        setError({ code: "auth.unknown_role" });
    }

    console.log("err.code:", error?.code);
  };

  return (
    <main className="min-h-screen bg-background">
      {/* Responsive layout:
          - Mobile: top hero image, form below
          - md+: split screen with divider */}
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
            <div className="flex justify-between mb-4">
              <BackButton />
              <LocaleToggle />
            </div>
            <header className="mb-6 sm:mb-8">
              <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
                {t("title")}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {t("subtitle")}
              </p>
            </header>

            {error && (
              <Alert variant="destructive" className="mb-6">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  <ErrorText err={error} />
                </AlertDescription>
              </Alert>
            )}

            <form className="space-y-6" onSubmit={handleLogin}>
              {/* Email */}
              <div className="space-y-2">
                <Label htmlFor="email" className="text-[13px] text-foreground">
                  {t("workEmail")}
                </Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="name@example.com"
                  value={form.email}
                  onChange={handleChange}
                  autoComplete="email"
                  className="h-10 rounded-md border border-input bg-background placeholder:text-muted-foreground"
                  required
                />
              </div>

              {/* Password */}
              <div className="space-y-2">
                <Label
                  htmlFor="password"
                  className="text-[13px] text-foreground"
                >
                  {t("password")}
                </Label>
                <div className="relative">
                  <Input
                    id="password"
                    name="password"
                    type={showPwd ? "text" : "password"}
                    placeholder={t("password")}
                    value={form.password}
                    onChange={handleChange}
                    autoComplete="current-password"
                    className="h-10 rounded-md border border-input bg-background pr-10 placeholder:text-muted-foreground"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((s) => !s)}
                    aria-label={showPwd ? "Hide password" : "Show password"}
                    className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground"
                  >
                    {showPwd ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </button>
                </div>
                {/* Forgot password link */}
                <p className="text-sm text-muted-foreground">
                  <Link
                    href={`/${locale}/request-password-reset`}
                    className="text-primary hover:underline"
                  >
                    {t("forgotPassword")}
                  </Link>
                </p>
              </div>

              {/* Login button */}
              <Button
                type="submit"
                disabled={loading}
                className="h-11 w-full bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                {loading ? t("loggingInButton") : t("loginButton")}
              </Button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
