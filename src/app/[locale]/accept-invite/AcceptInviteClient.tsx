// app/[locale]/accept-invite/AcceptInviteClient.tsx
"use client";

import { useEffect, useState, useTransition } from "react";
import Image from "next/image";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertCircle, Eye, EyeOff } from "lucide-react";
import LocaleToggle from "@/components/LocaleToggle";

type InviteStatus = "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED";
type StaffRole = "STAFF" | "SCHEDULER";

type StatusResponseOk = {
  ok: true;
  status: InviteStatus;
  email: string;
  role: StaffRole;
  hospitalName: string;
  expiresAt?: string;
};
type StatusResponseErr = { ok: false; error: string; detail?: string };
type StatusResponse = StatusResponseOk | StatusResponseErr;

type CompleteResponse =
  | { ok: true }
  | { ok: false; error: string; detail?: string };

type Props = { token?: string }; // make optional

export default function AcceptInviteClient({ token }: Props) {
  const t = useTranslations("AcceptInvite");
  const params = useParams<{ locale: string }>();
  const locale = (params?.locale as string) ?? "en";
  const router = useRouter();
  const search = useSearchParams();

  // Read token from URL if not provided as prop
  const tokenFromQs = search?.get("token") ?? "";
  const effectiveToken = token && token.length ? token : tokenFromQs;

  const [loading, setLoading] = useState<boolean>(true);
  const [invite, setInvite] = useState<StatusResponseOk | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [password, setPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");

  const [showPwd, setShowPwd] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [isSubmitting, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!effectiveToken) {
        setErrorMsg(t("errors.missingToken"));
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(
          `/api/auth/invite-status?token=${encodeURIComponent(effectiveToken)}`,
          {
            method: "GET",
            headers: { Accept: "application/json" },
            cache: "no-store",
          }
        );
        const data: StatusResponse = await res.json();
        if (cancelled) return;

        if (data.ok) setInvite(data);
        else
          setErrorMsg(
            data.detail ?? data.error ?? t("errors.invalidTokenGeneric")
          );
      } catch (err) {
        setErrorMsg((err as Error)?.message ?? t("errors.loadFailed"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [effectiveToken, t]);

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!invite) return;

    const p1 = password.trim();
    const p2 = confirmPassword.trim();

    if (p1.length < 8) {
      toast.error(t("toasts.passwordTooShort"));
      return;
    }
    if (p1 !== p2) {
      toast.error(t("toasts.passwordsMismatch"));
      return;
    }

    startTransition(async () => {
      try {
        const res = await fetch("/api/auth/complete-invite", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ token: effectiveToken, password: p1 }),
        });
        const data: CompleteResponse = await res.json();

        if (data.ok) {
          toast.success(t("toasts.successSet"));
          router.replace(`/${locale}/login?from=invite`);
        } else {
          const msgKey =
            data.detail && data.detail.startsWith("invite.")
              ? data.detail
              : undefined;
          toast.error(
            msgKey
              ? t(msgKey)
              : data.detail ?? data.error ?? t("toasts.serverError")
          );
        }
      } catch (err) {
        toast.error((err as Error)?.message ?? t("toasts.networkError"));
      }
    });
  };

  const roleLabel = invite
    ? t(`role.${invite.role}` as const).toLowerCase()
    : "";
  const statusMsg: Record<Exclude<InviteStatus, "PENDING">, string> = {
    ACCEPTED: t("status.accepted"),
    EXPIRED: t("status.expired"),
    REVOKED: t("status.revoked"),
  };

  return (
    <main className="min-h-screen bg-background">
      <div className="grid min-h-screen grid-cols-1 md:grid-cols-2">
        {/* Hero */}
        <div className="relative h-56 sm:h-72 md:h-auto md:min-h-screen">
          <Image
            src="/images/auth-side.png"
            alt={t("heroAlt")}
            fill
            priority
            className="object-cover"
            sizes="(min-width: 768px) 50vw, 100vw"
          />
        </div>

        {/* Panel */}
        <section className="flex items-center justify-center px-4 py-8 sm:px-6 md:border-l md:border-border md:px-8 md:py-10">
          <div className="w-full max-w-md">
            <div className="flex justify-end mb-4">
              <LocaleToggle />
            </div>

            <header className="mb-6 sm:mb-8">
              <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
                {loading
                  ? t("titleChecking")
                  : invite?.status === "PENDING"
                    ? t("titleSetPassword")
                    : t("titleStatus")}
              </h1>
              {!loading && invite?.status === "PENDING" && (
                <p className="mt-2 text-sm text-muted-foreground">
                  {t("subtitle", {
                    hospitalName: invite.hospitalName,
                    role: roleLabel,
                    email: invite.email,
                  })}
                </p>
              )}
            </header>

            {loading && (
              <div className="text-sm text-muted-foreground">
                {t("loading")}
              </div>
            )}

            {!loading && errorMsg && (
              <>
                <Alert variant="destructive" className="mb-6">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{errorMsg}</AlertDescription>
                </Alert>
                <Button
                  onClick={() => router.replace(`/${locale}/login`)}
                  className="h-11 w-full bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {t("buttons.goToLogin")}
                </Button>
              </>
            )}

            {!loading && !errorMsg && invite && invite.status !== "PENDING" && (
              <>
                <p className="mb-6 text-sm text-muted-foreground">
                  {statusMsg[invite.status]}
                </p>
                <Button
                  onClick={() => router.replace(`/${locale}/login`)}
                  className="h-11 w-full bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {t("buttons.goToLogin")}
                </Button>
              </>
            )}

            {!loading && !errorMsg && invite && invite.status === "PENDING" && (
              <form className="space-y-6" onSubmit={onSubmit}>
                <div className="space-y-2">
                  <Label
                    htmlFor="password"
                    className="text-[13px] text-foreground"
                  >
                    {t("labels.password")}
                  </Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPwd ? "text" : "password"}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.currentTarget.value)}
                      minLength={8}
                      required
                      placeholder={t("placeholders.password")}
                      className="h-10 rounded-md border border-input bg-background pr-10 placeholder:text-muted-foreground"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((s) => !s)}
                      aria-label={
                        showPwd
                          ? t("aria.hidePassword")
                          : t("aria.showPassword")
                      }
                      className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground"
                    >
                      {showPwd ? (
                        <EyeOff className="size-4" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label
                    htmlFor="confirm"
                    className="text-[13px] text-foreground"
                  >
                    {t("labels.confirm")}
                  </Label>
                  <div className="relative">
                    <Input
                      id="confirm"
                      type={showConfirm ? "text" : "password"}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) =>
                        setConfirmPassword(e.currentTarget.value)
                      }
                      minLength={8}
                      required
                      className="h-10 rounded-md border border-input bg-background pr-10 placeholder:text-muted-foreground"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((s) => !s)}
                      aria-label={
                        showConfirm
                          ? t("aria.hidePassword")
                          : t("aria.showPassword")
                      }
                      className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground"
                    >
                      {showConfirm ? (
                        <EyeOff className="size-4" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-11 w-full bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
                >
                  {isSubmitting
                    ? t("buttons.saving")
                    : t("buttons.setPassword")}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => router.replace(`/${locale}/login`)}
                  disabled={isSubmitting}
                  className="h-11 w-full"
                >
                  {t("buttons.cancel")}
                </Button>
              </form>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
