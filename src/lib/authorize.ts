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
    // Forward cookies so Supabase session cookies are sent to the auth endpoint
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ?? "http://localhost:3000";
    const url = new URL("/api/get-user-role", baseUrl);

    // forward cookie header (contains supabase session)
    const cookie = req.headers.get("cookie") ?? "";
    const res = await fetch(url.toString(), {
      method: "GET",
      headers: {
        cookie,
        // Optionally forward an authorization header too:
        // Authorization: req.headers.get('authorization') ?? ''
      },
      // keep same credentials policy on the server
    });

    if (!res.ok) return null;
    const payload = await res.json();

    // payload shape depends on your /get-user-role implementation.
    // Normalize here:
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
