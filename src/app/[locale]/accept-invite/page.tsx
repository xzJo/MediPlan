// app/[locale]/accept-invite/page.tsx
"use client";

import { useSearchParams, useRouter, useParams } from "next/navigation";
import { useState, useTransition } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export default function AcceptInvitePage() {
  const sp = useSearchParams();
  const token = sp.get("token") ?? "";
  const router = useRouter();
  const { locale } = useParams<{ locale: string }>();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [isPending, startTransition] = useTransition();

  const submit = () => {
    if (!token) {
      toast.error("Invalid or missing invite token");
      return;
    }
    if (!password || password !== confirm) {
      toast.error("Passwords must match");
      return;
    }
    startTransition(async () => {
      const res = await fetch(`/api/auth/complete-invite`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json?.error ?? "Failed to accept invite");
        return;
      }
      toast.success("Password set! Please log in.");
      router.replace(`/${locale}/login`);
    });
  };

  return (
    <div className="mx-auto max-w-md p-4">
      <h1 className="text-xl font-semibold mb-3">Set your password</h1>
      <div className="space-y-2">
        <Input
          type="password"
          placeholder="New password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Input
          type="password"
          placeholder="Confirm password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
        <Button onClick={submit} disabled={isPending}>
          {isPending ? "Setting…" : "Set password"}
        </Button>
      </div>
    </div>
  );
}
