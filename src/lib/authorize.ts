// apps/mediplan/lib/authorize.ts
import { NextRequest } from "next/server";

export type AuthUser = {
  id: string;
  email?: string;
  role?: string;
};

export async function authorizeUser(
  req: NextRequest
): Promise<AuthUser | null> {
  try {
    // Use same origin as incoming request
    const origin = req.nextUrl.origin;
    const url = new URL("/api/get-user-role", origin);

    const cookie = req.headers.get("cookie") ?? "";

    const res = await fetch(url.toString(), {
      method: "POST",
      headers: {
        cookie,
        "Content-Type": "application/json",
      },
      // If your get-user-role expects a body, add it here
      body: JSON.stringify({}),
    });

    console.log("authorizeUser -> get-user-role status:", res.status);

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.warn("get-user-role error body:", text);
      return null;
    }

    const payload = await res.json();

    return {
      id: payload.userId ?? payload.id,
      email: payload.email,
      role: payload.role,
    };
  } catch (err) {
    console.error("authorizeUser error:", err);
    return null;
  }
}
