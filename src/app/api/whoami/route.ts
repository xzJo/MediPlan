// app/api/whoami/route.ts
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

export async function GET() {
  const raw = await cookies();
  const store = raw as unknown as {
    get: (name: string) => { value?: string } | undefined;
    set?: (name: string, value: string, options?: CookieOptions) => void;
    getAll?: () => Array<{ name: string; value: string }>;
  };

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get: (n) => store.get(n)?.value,
        set: (n, v, o) => store.set?.(n, v, o),
        remove: (n, o) => store.set?.(n, "", { ...o, maxAge: 0 }),
      },
    }
  );

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  const cookieNames = store.getAll?.()?.map((c) => c.name) ?? [];
  return NextResponse.json({
    user,
    error: error?.message ?? null,
    cookieNames,
  });
}
