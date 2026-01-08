"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertCircle, CheckCircle2, Eye, EyeOff } from "lucide-react";
import { Label } from "@/components/ui/label";
import LocaleToggle from "@/components/LocaleToggle";
import { toast } from "sonner";
import type { AppError } from "@/types/error";
import { fromSupabase } from "@/lib/error-map";
import ErrorText from "@/components/ErrorText";
import AuthSideImage from "@/components/AuthSideImage";

export function ResetPasswordClient() {
  const t = useTranslations("ResetPassword");
  const tVal = useTranslations("Validation");
  const router = useRouter();

  const [form, setForm] = useState({
    password: "",
  });

  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const [sessionReady, setSessionReady] = useState(false);

  const pwdInputRef = useRef<HTMLInputElement>(null);
  const hasResetRef = useRef(false);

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

  /* ------------------ session bootstrap (unchanged logic) ------------------ */
  useEffect(() => {
    let unsub: { unsubscribe: () => void } | null = null;

    (async () => {
      const url = new URL(window.location.href);
      const code = url.searchParams.get("code");

      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          setError({ code: "reset.invalid_link" });
          return;
        }
      }

      const hash = window.location.hash?.slice(1) || "";
      if (hash) {
        const hp = new URLSearchParams(hash);
        const errCode = hp.get("error_code");
        const access_token = hp.get("access_token");
        const refresh_token = hp.get("refresh_token");

        if (errCode) {
          setError({ code: "reset.invalid_link" });
          return;
        }

        if (access_token && refresh_token) {
          const { error } = await supabase.auth.setSession({
            access_token,
            refresh_token,
          });
          if (error) {
            setError({ code: "reset.invalid_link" });
            return;
          }
        }
      }

      const { data } = supabase.auth.onAuthStateChange((_e, session) => {
        if (session) setSessionReady(true);
      });
      unsub = data.subscription;

      setTimeout(async () => {
        const { data } = await supabase.auth.getSession();
        if (data.session) {
          setSessionReady(true);
        } else if (!error && !hasResetRef.current) {
          setError({ code: "reset.invalid_link" });
        }
      }, 150);
    })();

    return () => unsub?.unsubscribe();
  }, [error]);

  /* ------------------------------ submit ------------------------------ */
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitted(true);
    setError(null);

    if (!allPwdOk) {
      pwdInputRef.current?.focus();
      return;
    }

    setLoading(true);

    try {
      const { error } = await supabase.auth.updateUser({
        password: form.password,
      });

      if (error) {
        console.error("Supabase updateUser error:", error);
        setError(fromSupabase(error));
      } else {
        hasResetRef.current = true;
        toast.success(t("success"));
        await supabase.auth.signOut();
        router.push("/login");
      }
    } catch {
      setError({ code: "common.network" });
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
            <div className="flex justify-end mb-4">
              <LocaleToggle />
            </div>

            <header className="mb-6 sm:mb-8">
              <h1 className="text-2xl font-semibold sm:text-3xl">
                {t("title")}
              </h1>
            </header>

            {error && (
              <Alert variant="destructive" className="mb-6">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  <ErrorText err={error} />
                </AlertDescription>
              </Alert>
            )}

            {(sessionReady || error) && (
              <form className="space-y-6" onSubmit={handleSubmit}>
                {/* Password */}
                <div className="space-y-2">
                  <Label htmlFor="password">{t("newPassword.label")}</Label>
                  <div className="relative">
                    <Input
                      ref={pwdInputRef}
                      id="password"
                      name="password"
                      type={showPwd ? "text" : "password"}
                      value={form.password}
                      onChange={handleChange}
                      autoComplete="new-password"
                      aria-invalid={showPwdInvalid || undefined}
                      className={
                        "pr-10 " +
                        (showPwdInvalid ? "border-destructive" : "border-input")
                      }
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((s) => !s)}
                      className="absolute inset-y-0 right-0 w-10 grid place-items-center"
                    >
                      {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>

                  {showPwdInvalid && (
                    <p className="text-sm text-destructive">
                      {t("passwordInvalid")}
                    </p>
                  )}

                  <ul className="mt-2 grid gap-2">
                    <Requirement
                      met={pwdRules.length}
                      text={t("passwordReqChar")}
                      highlightUnmet={submitted}
                    />
                    <Requirement
                      met={pwdRules.upper}
                      text={t("passwordReqUppercase")}
                      highlightUnmet={submitted}
                    />
                    <Requirement
                      met={pwdRules.lower}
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

                <Button
                  type="submit"
                  disabled={loading}
                  className="h-11 w-full"
                >
                  {loading ? t("resettingPassword") : t("resetPassword")}
                </Button>
              </form>
            )}

            {!sessionReady && !error && (
              <div className="text-muted-foreground">{t("checkingLink")}</div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

/* ---------------- requirement item ---------------- */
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
          met
            ? "text-primary"
            : unmet
            ? "text-destructive"
            : "text-muted-foreground"
        }
        size={16}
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
