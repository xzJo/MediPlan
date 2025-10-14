// app/(app)/[locale]/settings/page.tsx
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations, useLocale } from "next-intl";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabaseClient";
import { resetPasswordForEmail } from "./actions";
import { Loader } from "@/components/Loader";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export default function SettingsPage() {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("Settings");
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    const checkAuth = async () => {
      const { data: session } = await supabase.auth.getSession();
      const currentUser = session?.session?.user;

      if (!currentUser) {
        router.replace("/login");
        return;
      }

      setUser(currentUser);

      setLoading(false);
    };

    checkAuth();
  }, [router]);

  const handleResetPassword = async () => {
    if (!user?.email) return;

    setResetting(true);
    try {
      const result = await resetPasswordForEmail(user.email, locale);

      if (result.success) {
        toast.success(t("resetPassword.success"));
      } else {
        toast.error(t("resetPassword.error"));
      }
    } catch {
      toast.error(t("resetPassword.error"));
    } finally {
      setResetting(false);
    }
  };

  if (loading) return <Loader fullscreen />;

  return (
    <div className="p-6 ">
      <div className="flex">
        <Button
          onClick={handleResetPassword}
          disabled={resetting}
          variant="outline"
        >
          {resetting
            ? t("resetPassword.requesting")
            : t("resetPassword.button")}
        </Button>
      </div>
    </div>
  );
}
