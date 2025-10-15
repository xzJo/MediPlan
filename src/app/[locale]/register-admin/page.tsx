// app/[locale]/register-admin/page.tsx
"use client";

import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertCircle, CheckCircle2, Eye, EyeOff } from "lucide-react";
import Image from "next/image";
import LocaleToggle from "@/components/LocaleToggle";
import BackButton from "@/components/BackButton";
import { toast } from "sonner";
import type { AppError } from "@/types/error";
import { fromApi } from "@/lib/error-map";
import ErrorText from "@/components/ErrorText";

export default function RegisterAdminPage() {
  const t = useTranslations("RegisterAdmin");

  const [form, setForm] = useState({
    email: "",
    password: "",
    hospitalName: "",
    hospitalAddress: "",
  });

  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  // NEW: track submit to show validation state
  const [submitted, setSubmitted] = useState(false);
  const pwdInputRef = useRef<HTMLInputElement>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const pwdRules = useMemo(() => {
    const pwd = form.password;
    return {
      length: pwd.length >= 8,
      lower: /[a-z]/.test(pwd),
      upper: /[A-Z]/.test(pwd),
      number: /[0-9]/.test(pwd),
    };
  }, [form.password]);

  const allPwdOk =
    pwdRules.length && pwdRules.lower && pwdRules.upper && pwdRules.number;

  const showPwdInvalid = submitted && !allPwdOk;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitted(true);
    setError(null);

    // Client-side password validation gate
    if (!allPwdOk) {
      // visually indicate + focus
      pwdInputRef.current?.focus();
      return;
    }

    setLoading(true);

    const res = await fetch("/api/register-admin", {
      method: "POST",
      body: JSON.stringify(form),
      headers: { "Content-Type": "application/json" },
    });

    const data = await res.json();
    setLoading(false);

    if (!res.ok) {
      setError(fromApi(data));
    } else {
      toast.success(t("adminRegistered"));
    }
  };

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

            <form className="space-y-6" onSubmit={handleSubmit}>
              {/* Work email */}
              <div className="space-y-2">
                <Label htmlFor="email" className="text-[13px] text-foreground">
                  {t("workEmail")}
                </Label>
                <Input
                  id="email"
                  type="email"
                  name="email"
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
                    ref={pwdInputRef}
                    id="password"
                    type={showPwd ? "text" : "password"}
                    name="password"
                    placeholder={t("password")}
                    value={form.password}
                    onChange={handleChange}
                    autoComplete="new-password"
                    aria-invalid={showPwdInvalid || undefined}
                    aria-describedby={
                      showPwdInvalid ? "password-error" : undefined
                    }
                    className={
                      "h-10 rounded-md border bg-background pr-10 placeholder:text-muted-foreground " +
                      (showPwdInvalid
                        ? "border-destructive focus-visible:ring-destructive"
                        : "border-input")
                    }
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

                {/* Inline password error (only after submit) */}
                {showPwdInvalid && (
                  <p
                    id="password-error"
                    className="mt-1 text-sm text-destructive"
                  >
                    {t("passwordInvalid")}{" "}
                    {/* e.g., "Please meet all password requirements." */}
                  </p>
                )}

                {/* Requirements: unmet ones turn red after submit */}
                <ul className="mt-2 grid gap-2">
                  <Requirement
                    met={pwdRules.length}
                    text={t("passwordReqChar")}
                    highlightUnmet={submitted}
                  />
                  <Requirement
                    met={pwdRules.lower}
                    text={t("passwordReqUppercase")}
                    highlightUnmet={submitted}
                  />
                  <Requirement
                    met={pwdRules.upper}
                    text={t("passwordReqLowercase")}
                    highlightUnmet={submitted}
                  />
                  <Requirement
                    met={pwdRules.number}
                    text={t("passwordReqNum")}
                    highlightUnmet={submitted}
                  />
                </ul>
              </div>

              {/* Hospital name */}
              <div className="space-y-2">
                <Label
                  htmlFor="hospitalName"
                  className="text-[13px] text-foreground"
                >
                  {t("hospitalName")}
                </Label>
                <Input
                  id="hospitalName"
                  type="text"
                  name="hospitalName"
                  placeholder={t("hospitalName")}
                  value={form.hospitalName}
                  onChange={handleChange}
                  className="h-10 rounded-md border border-input bg-background placeholder:text-muted-foreground"
                  required
                />
              </div>

              {/* Hospital address (optional) */}
              <div className="space-y-2">
                <Label
                  htmlFor="hospitalAddress"
                  className="text-[13px] text-foreground"
                >
                  {t("hospitalAddress")}
                </Label>
                <Input
                  id="hospitalAddress"
                  type="text"
                  name="hospitalAddress"
                  placeholder={t("hospitalAddressPlaceholder")}
                  value={form.hospitalAddress}
                  onChange={handleChange}
                  className="h-10 rounded-md border border-input bg-background placeholder:text-muted-foreground"
                />
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="h-11 w-full bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                {loading ? t("registeringButton") : t("registerButton")}
              </Button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}

function Requirement({
  met,
  text,
  highlightUnmet,
}: {
  met: boolean;
  text: string;
  highlightUnmet?: boolean;
}) {
  const unmet = highlightUnmet && !met;
  return (
    <li className="flex items-start gap-2 text-sm">
      <CheckCircle2
        className={
          "mt-0.5 size-4 " +
          (met
            ? "text-primary"
            : unmet
              ? "text-destructive"
              : "text-muted-foreground")
        }
        aria-hidden="true"
      />
      <span
        className={
          met
            ? "text-foreground"
            : unmet
              ? "text-destructive"
              : "text-muted-foreground"
        }
      >
        {text}
      </span>
    </li>
  );
}
