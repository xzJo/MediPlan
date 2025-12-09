// app/scheduler/page.tsx
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import Loader from "@/components/Loader";
import RoleLandingClient from "../RoleLandingClient";

export default function SchedulerDashboard() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);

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

      setLoading(false);
    };

    checkRole();
  }, [router]);

  if (loading) return <Loader fullscreen />;

  return <RoleLandingClient />;
}
