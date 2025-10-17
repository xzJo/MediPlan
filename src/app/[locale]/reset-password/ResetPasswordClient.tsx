// app/[locale]/reset-password/ResetPasswordClient.tsx
"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { AlertCircle, Eye, EyeOff } from "lucide-react";
import LocaleToggle from "@/components/LocaleToggle";
import { toast } from "sonner";
import type { AppError } from "@/types/error";
import { fromSupabase } from "@/lib/error-map";
import ErrorText from "@/components/ErrorText";
import AuthSideImage from "@/components/AuthSideImage";

type FormData = {
  password: string;
  confirmPassword: string;
};

export function ResetPasswordClient() {
  const t = useTranslations("ResetPassword");
  const tVal = useTranslations("Validation");
  const router = useRouter();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  // Controls when the form is displayed, waiting for session establishment
  const [sessionReady, setSessionReady] = useState(false);

  const formSchema = useMemo(() => {
    return z
      .object({
        password: z.string().min(8, tVal("password.min", { min: 8 })),
        confirmPassword: z.string(),
      })
      .refine((data) => data.password === data.confirmPassword, {
        message: tVal("password.mismatch"),
        path: ["confirmPassword"],
      });
  }, [tVal]);

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  useEffect(() => {
    // to store data.subcription (listens to auth events)
    let unsub: { unsubscribe: () => void } | null = null;

    (async () => {
      // 1) Handle the NEW password reset flow — Supabase sends ?code=... in URL query
      const url = new URL(window.location.href);
      const code = url.searchParams.get("code");

      if (code) {
        // Exchange the "code" for a session
        const { error: exErr } =
          await supabase.auth.exchangeCodeForSession(code);

        if (exErr) {
          // If invalid or expired code, show an error message
          setError({ code: "reset.invalid_link" });
          return;
        }
      }

      // 2) Handle the OLD password reset flow — tokens come in the URL hash (#)
      const hash = window.location.hash?.slice(1) || "";
      if (hash) {
        const hp = new URLSearchParams(hash);
        const errCode = hp.get("error_code");
        const access_token = hp.get("access_token");
        const refresh_token = hp.get("refresh_token");

        // If Supabase returned an error code in the hash, link is invalid
        if (errCode) {
          setError({ code: "reset.invalid_link" });
          return;
        }

        // If access and refresh tokens exist, manually set the session
        if (access_token && refresh_token) {
          const { error: sessErr } = await supabase.auth.setSession({
            access_token,
            refresh_token,
          });

          if (sessErr) {
            // Setting the session failed — invalid or expired link
            setError({ code: "reset.invalid_link" });
            return;
          }
        }
      }

      // 3) Wait for a session to exist — Supabase may take a moment to apply it
      const { data } = supabase.auth.onAuthStateChange((_event, session) => {
        // Once a session is active, mark the reset form as ready to show
        if (session) setSessionReady(true);
      });

      // Store the unsubscribe function so we can clean up later
      unsub = data.subscription;

      // 4) Do one more final check after a short delay (150ms)
      setTimeout(async () => {
        const { data: s } = await supabase.auth.getSession();

        if (s?.session) {
          // Session successfully established — user can now reset password
          setSessionReady(true);
        } else if (!error) {
          // No valid session — likely invalid or expired reset link
          setError({ code: "reset.invalid_link" });
        }
      }, 150);
    })();

    // Cleanup: unsubscribe from the onAuthStateChange listener when component unmounts
    return () => unsub?.unsubscribe();
  }, []); // Run only on initial mount

  const onSubmit = async (data: FormData) => {
    setLoading(true);
    setError(null);

    try {
      const { error: upErr } = await supabase.auth.updateUser({
        password: data.password,
      });

      if (upErr) {
        // Map known Supabase codes; otherwise show a generic update_failed
        const mapped = fromSupabase(upErr);
        setError(
          mapped?.code === "common.network"
            ? { code: "reset.update_failed" }
            : mapped
        );
      } else {
        toast.success(t("success"));
        await supabase.auth.signOut();
        router.push("/login");
      }
    } catch (_e) {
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
              <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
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

            {/* Display form only when session is confirmed ready or an error occurred */}
            {(sessionReady || error) && (
              <Form {...form}>
                <form
                  onSubmit={form.handleSubmit(onSubmit)}
                  className="space-y-6"
                >
                  <FormField
                    control={form.control}
                    name="password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t("newPassword.label")}</FormLabel>
                        <FormControl>
                          <div className="relative">
                            <Input
                              type={showPassword ? "text" : "password"}
                              placeholder={t("newPassword.label")}
                              {...field}
                              className="pr-10"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground"
                            >
                              {showPassword ? (
                                <EyeOff className="size-4" />
                              ) : (
                                <Eye className="size-4" />
                              )}
                            </button>
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="confirmPassword"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t("confirmPassword.label")}</FormLabel>
                        <FormControl>
                          <div className="relative">
                            <Input
                              type={showConfirmPassword ? "text" : "password"}
                              placeholder={t("confirmPassword.label")}
                              {...field}
                              className="pr-10"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setShowConfirmPassword(!showConfirmPassword)
                              }
                              className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground"
                            >
                              {showConfirmPassword ? (
                                <EyeOff className="size-4" />
                              ) : (
                                <Eye className="size-4" />
                              )}
                            </button>
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <Button
                    type="submit"
                    disabled={loading || !sessionReady}
                    className="w-full"
                  >
                    {loading ? t("updating") : t("submit")}
                  </Button>
                </form>
              </Form>
            )}
            {/* Show a loading indicator while the session check is ongoing and no error is present */}
            {!sessionReady && !error && (
              <div className="text-muted-foreground">{t("checkingLink")}</div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
