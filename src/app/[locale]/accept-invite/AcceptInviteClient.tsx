// app/[locale]/accept-invite/AcceptInviteClient.tsx
"use client";

import { useEffect, useState, useTransition } from "react";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";

// shadcn/ui
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type InviteStatus = "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED";
type StaffRole = "STAFF" | "SCHEDULER";

type StatusResponseOk = {
  ok: true;
  status: InviteStatus;
  email: string;
  role: StaffRole;
  hospitalName: string;
  // (optional) if your API returns it
  expiresAt?: string;
};

type StatusResponseErr = {
  ok: false;
  error: string;
  detail?: string;
};

type StatusResponse = StatusResponseOk | StatusResponseErr;

type CompleteResponse =
  | { ok: true }
  | { ok: false; error: string; detail?: string };

type Props = { token: string };

export default function AcceptInviteClient({ token }: Props) {
  const params = useParams<{ locale: string }>();
  const locale = (params?.locale as string) ?? "en";
  const router = useRouter();

  const [loading, setLoading] = useState<boolean>(true);
  const [invite, setInvite] = useState<StatusResponseOk | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [password, setPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");

  const [isSubmitting, startTransition] = useTransition();

  // Load invite status
  useEffect(() => {
    let cancelled = false;

    async function run(): Promise<void> {
      if (!token) {
        setErrorMsg("Missing or invalid invite token.");
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(
          `/api/auth/invite-status?token=${encodeURIComponent(token)}`,
          {
            method: "GET",
            headers: { Accept: "application/json" },
            cache: "no-store",
          }
        );
        const data: StatusResponse = await res.json();

        if (cancelled) return;

        if (data.ok) {
          setInvite(data);
        } else {
          setErrorMsg(data.detail ?? data.error ?? "Invalid invite token.");
        }
      } catch (err) {
        setErrorMsg((err as Error)?.message ?? "Failed to load invite.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!invite) return;

    const p1 = password.trim();
    const p2 = confirmPassword.trim();

    if (p1.length < 8) {
      toast.error("Password must be at least 8 characters.");
      return;
    }
    if (p1 !== p2) {
      toast.error("Passwords do not match.");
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
          body: JSON.stringify({ token, password: p1 }),
        });
        const data: CompleteResponse = await res.json();

        if (data.ok) {
          toast.success("Your password has been set. You can now sign in.");
          // Send them to login after success
          router.replace(`/${locale}/login?from=invite`);
        } else {
          // Handle specific server-side errors if you return i18n keys
          toast.error(
            data.detail ?? data.error ?? "Could not complete invite."
          );
        }
      } catch (err) {
        toast.error((err as Error)?.message ?? "Network error.");
      }
    });
  };

  // Render states
  if (loading) {
    return (
      <div className="w-full max-w-md mx-auto p-4">
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Checking your invite…
          </CardContent>
        </Card>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="w-full max-w-md mx-auto p-4">
        <Card>
          <CardContent className="p-6 space-y-4">
            <p className="text-red-600">{errorMsg}</p>
            <Button onClick={() => router.replace(`/${locale}/login`)}>
              Go to login
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!invite) {
    // Defensive fallback
    return null;
  }

  if (invite.status !== "PENDING") {
    const messageByStatus: Record<Exclude<InviteStatus, "PENDING">, string> = {
      ACCEPTED: "This invite was already accepted. You can sign in.",
      EXPIRED:
        "This invite has expired. Please contact your admin for a new invite.",
      REVOKED: "This invite was revoked. Please contact your admin.",
    };

    // status is narrowed to ACCEPTED | EXPIRED | REVOKED here,
    // so this index is safe and correctly typed.
    const msg = messageByStatus[invite.status];

    return (
      <div className="w-full max-w-md mx-auto p-4">
        <Card>
          <CardContent className="p-6 space-y-4">
            <h1 className="text-lg font-semibold">Invite status</h1>
            <p className="text-sm text-muted-foreground">{msg}</p>
            <Button onClick={() => router.replace(`/${locale}/login`)}>
              Go to login
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // PENDING → show password form
  return (
    <div className="w-full max-w-md mx-auto p-4">
      <Card>
        <CardContent className="p-6 space-y-6">
          <div className="space-y-1">
            <h1 className="text-lg font-semibold">Set your password</h1>
            <p className="text-sm text-muted-foreground">
              You’re joining{" "}
              <span className="font-medium">{invite.hospitalName}</span> as{" "}
              <span className="font-medium">{invite.role.toLowerCase()}</span>{" "}
              using <span className="font-medium">{invite.email}</span>.
            </p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="password">New password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.currentTarget.value)}
                minLength={8}
                required
                placeholder="At least 8 characters"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirm">Confirm password</Label>
              <Input
                id="confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.currentTarget.value)}
                minLength={8}
                required
              />
            </div>

            <div className="pt-2 flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => router.replace(`/${locale}/login`)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Saving…" : "Set password"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
