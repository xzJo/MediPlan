// app/admin/AdminDashboardClient.tsx
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { Loader } from "@/components/Loader";
import { Button } from "@/components/ui/button";
import { getUserRole } from "./action";

export default function AdminDashboardClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const checkRole = async () => {
      try {
        const { data: session } = await supabase.auth.getSession();
        const user = session?.session?.user;

        if (!user) {
          router.replace("/login");
          return;
        }

        const data = await getUserRole(user.id);

        if (!data || data.role !== "admin") {
          router.replace("/unauthorized");
          return;
        }

        setLoading(false);
      } catch (err) {
        console.error("Error checking role:", err);
        router.replace("/login");
      }
    };

    checkRole();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.error("Error signing out:", err);
    } finally {
      router.replace("/login");
    }
  };

  if (loading) return <Loader fullscreen />;

  return (
    <div className="p-4">
      <div className="flex justify-between items-center mb-4">
        <p>this is just a placeholder for admin/dashboard</p>
        <h1 className="text-xl font-semibold">
          Welcome to the admin dashboard
        </h1>
        <Button onClick={handleLogout} variant="outline">
          Logout
        </Button>
      </div>
      {/* Dashboard content goes here */}
    </div>
  );
}
