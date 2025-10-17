// app/[locale]/request-password-reset/RequestPasswordResetClient.tsx
"use client";

import { useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertCircle } from "lucide-react";
import LocaleToggle from "@/components/LocaleToggle";
import { toast } from "sonner";
import { resetPasswordForEmail } from "./actions";
import BackButton from "@/components/BackButton";
import AuthSideImage from "@/components/AuthSideImage";

export function RequestPasswordResetClient() {
  const t = useTranslations("RequestResetPassword");
  const locale = useLocale();

  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!email.trim()) {
      setError(t("errors.emailRequired"));
      return;
    }

    setLoading(true);
    try {
      // NOTE: The 'actions' file must be located next to this file or the page.tsx
      const result = await resetPasswordForEmail(email.trim(), locale);

      if (result.success) {
        toast.success(t("success"));
      } else {
        // Since the error structure is simple, we rely on i18n key for a generic failure
        setError(t("unexpected"));
      }
    } catch {
      setError(t("unexpected"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-background">
      <div className="grid min-h-screen grid-cols-1 md:grid-cols-2">
        <AuthSideImage />

        <section className="flex items-center justify-center px-4 py-8 sm:px-6 md:border-l md:border-border md:px-8 md:py-10">
          <div className="w-full max-w-md">
            <div className="flex justify-between mb-4">
              <BackButton />
              <LocaleToggle />
            </div>

            <header className="mb-6 sm:mb-8">
              <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
                {t("title")} {/* e.g., "Forgot password" */}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {t("subtitle")}{" "}
                {/* e.g., "Enter your email to receive a reset link." */}
              </p>
            </header>

            {error && (
              <Alert variant="destructive" className="mb-6">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <form className="space-y-6" onSubmit={handleSubmit}>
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
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  className="h-10 rounded-md border border-input bg-background placeholder:text-muted-foreground"
                  required
                />
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="h-11 w-full bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                {loading ? t("sendingButton") : t("sendButton")}
                {/* e.g., sendingButton="Sending...", sendButton="Send reset link" */}
              </Button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
