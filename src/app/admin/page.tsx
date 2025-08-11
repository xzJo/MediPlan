// app/admin/page.tsx
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { Loader } from "@/components/loader";
import { Button } from "@/components/ui/button";

export default function AdminDashboard() {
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

      if (data.role !== "admin") {
        router.replace("/unauthorized");
        return;
      }

      setLoading(false);
    };

    checkRole();
  }, []);

  const handleLogout = async () => {
    // Ends the session on client and server (via cookie removal)
    await supabase.auth.signOut();
    router.replace("/login");
  };

  if (loading) return <Loader fullscreen />;

  return (
    <div className="p-4">
      <div className="flex justify-between items-center mb-4">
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
