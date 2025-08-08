// app/register-admin/page.tsx
"use client";

import { useState } from "react";

export default function RegisterAdminPage() {
  const [form, setForm] = useState({
    email: "",
    password: "",
    hospitalName: "",
    hospitalAddress: "",
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async () => {
    setLoading(true);
    setError("");

    const res = await fetch("/api/register-admin", {
      method: "POST",
      body: JSON.stringify(form),
      headers: { "Content-Type": "application/json" },
    });

    const data = await res.json();
    setLoading(false);

    if (!res.ok) {
      setError(data.error);
    } else {
      alert("Admin registered! Please verify your email.");
    }
  };

  return (
    <div className="max-w-md mx-auto mt-10 space-y-4">
      <h1 className="text-xl font-semibold">Register Admin</h1>
      <input
        type="email"
        name="email"
        placeholder="Email"
        value={form.email}
        onChange={handleChange}
        className="w-full p-2 border rounded"
      />
      <input
        type="password"
        name="password"
        placeholder="Password"
        value={form.password}
        onChange={handleChange}
        className="w-full p-2 border rounded"
      />
      <input
        type="text"
        name="hospitalName"
        placeholder="Hospital Name"
        value={form.hospitalName}
        onChange={handleChange}
        className="w-full p-2 border rounded"
      />
      <input
        type="text"
        name="hospitalAddress"
        placeholder="Hospital Address (optional)"
        value={form.hospitalAddress}
        onChange={handleChange}
        className="w-full p-2 border rounded"
      />
      <button
        onClick={handleSubmit}
        disabled={loading}
        className="w-full bg-blue-600 text-white py-2 rounded"
      >
        {loading ? "Registering..." : "Register Admin"}
      </button>
      {error && <p className="text-red-500">{error}</p>}
    </div>
  );
}
