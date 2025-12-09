"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { Loader } from "@/components/Loader";
import { getUserRole } from "./action";

const defaultRouteByRole: Record<string, string> = {
  admin: "/staff-management",
  scheduler: "/scheduler/schedules",
  staff: "/staff/schedules",
};

export default function RoleLandingClient() {
  const router = useRouter();

  useEffect(() => {
    const checkRoleAndRedirect = async () => {
      try {
        const { data: session } = await supabase.auth.getSession();
        const user = session?.session?.user;

        if (!user) {
          router.replace("/login");
          return;
        }

        const data = await getUserRole(user.id);

        if (!data || !data.role) {
          router.replace("/unauthorized");
          return;
        }

        const target = defaultRouteByRole[data.role];

        if (!target) {
          router.replace("/unauthorized");
          return;
        }

        router.replace(target);
      } catch (err) {
        console.error("Error checking role:", err);
        router.replace("/login");
      }
    };

    void checkRoleAndRedirect();
  }, [router]);

  // Just show a spinner while we decide where to send them
  return <Loader fullscreen />;
}
