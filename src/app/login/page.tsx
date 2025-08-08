// app/login/page.tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

export default function LoginPage() {
  const [form, setForm] = useState({ email: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleLogin = async () => {
    setLoading(true);
    setError("");

    const { data, error } = await supabase.auth.signInWithPassword({
      email: form.email,
      password: form.password,
    });

    console.log("Sign in result:", { data, error });

    if (error || !data.user) {
      setLoading(false);
      setError(error?.message || "Login failed");
      return;
    }

    // Call API to get role
    const res = await fetch("/api/get-user-role", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: data.user.id }),
    });

    const result = await res.json();
    console.log("User role result:", result);
    setLoading(false);

    if (res.ok) {
      // Redirect based on role
      switch (result.role) {
        case "admin":
          console.log("Redirecting to admin dashboard...");
          router.push("/admin");
          break;
        case "scheduler":
          router.push("/scheduler");
          break;
        case "staff":
          router.push("/staff");
          break;
        default:
          setError("Unknown role");
      }
    } else {
      setError(result.error || "Failed to get role");
    }
  };

  return (
    <div className="max-w-md mx-auto mt-10 space-y-4">
      <h1 className="text-xl font-semibold">Login</h1>
      <input
        name="email"
        type="email"
        placeholder="Email"
        value={form.email}
        onChange={handleChange}
        className="w-full p-2 border rounded"
      />
      <input
        name="password"
        type="password"
        placeholder="Password"
        value={form.password}
        onChange={handleChange}
        className="w-full p-2 border rounded"
      />
      <button
        onClick={handleLogin}
        disabled={loading}
        className="w-full bg-blue-600 text-white py-2 rounded"
      >
        {loading ? "Logging in..." : "Login"}
      </button>
      {error && <p className="text-red-500">{error}</p>}
    </div>
  );
}
