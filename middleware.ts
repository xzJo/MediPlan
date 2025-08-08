// middleware.ts
import { createMiddlewareClient } from "@supabase/auth-helpers-nextjs";
import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export async function middleware(req: NextRequest) {
  const res = NextResponse.next();

  // Create Supabase client for middleware
  const supabase = createMiddlewareClient({ req, res });

  // Get user session
  const {
    data: { session },
  } = await supabase.auth.getSession();

  // Not logged in? Redirect to login
  if (!session?.user) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const userId = session.user.id;

  // Get role from Profile table
  const profile = await prisma.profile.findUnique({
    where: { id: userId },
    select: { role: true },
  });

  if (!profile) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const role = profile.role;
  const pathname = req.nextUrl.pathname;

  // Map roles to allowed paths
  const rolePaths: Record<string, string> = {
    admin: "/admin",
    scheduler: "/scheduler",
    staff: "/staff",
  };

  // Is user trying to access a dashboard?
  if (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/scheduler") ||
    pathname.startsWith("/staff")
  ) {
    if (!pathname.startsWith(rolePaths[role])) {
      // Wrong role, redirect to correct dashboard
      return NextResponse.redirect(new URL(rolePaths[role], req.url));
    }
  }

  return res;
}

// Paths the middleware should run on
export const config = {
  matcher: ["/admin/:path*", "/scheduler/:path*", "/staff/:path*"],
};
