// app/[locale]/actions.ts

export async function getUserRole(userId: string) {
  const res = await fetch("/api/get-user-role", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Failed to fetch user role: ${res.status} ${text}`);
  }

  return res.json();
}
