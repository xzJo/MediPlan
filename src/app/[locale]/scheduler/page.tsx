// app/scheduler/page.tsx
"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import Loader from "@/components/Loader";

export const runtime = "nodejs";

export default function SchedulerDashboard() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const checkRole = async () => {
      const { data: session } = await supabase.auth.getSession();
      const user = session?.session?.user;

      if (!user) {
        router.replace("/login");
        return;
      }

      const res = await fetch("/api/get-user-role", {
        method: "POST",
        body: JSON.stringify({ userId: user.id }),
        headers: { "Content-Type": "application/json" },
      });

      const data = await res.json();

      if (data.role !== "scheduler") {
        router.replace("/unauthorized"); // Or show 403
        return;
      }

      const target = `${pathname.replace(/\/$/, "")}/staff-management`;
      router.replace(target);
    };

    checkRole();
  }, [router, pathname]);

  return <Loader fullscreen />;
}
