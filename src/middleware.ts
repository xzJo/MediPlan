// middleware.ts
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import createIntlMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

export const runtime = "nodejs";
const intlMiddleware = createIntlMiddleware(routing);

export async function middleware(request: NextRequest) {
  const intlResponse = intlMiddleware(request);
  const response =
    intlResponse instanceof NextResponse ? intlResponse : NextResponse.next();

  const { pathname, origin, search } = request.nextUrl;

  // Locale-aware public routes
  const publicPaths = [
    "/",
    "/login",
    "/register-admin",
    "/register-scheduler",
    "/accept-invite",
    "/request-password-reset",
    "/reset-password",
    "/forgot-password",
  ];

  const isLocaleRoot = routing.locales.some(
    (locale) => pathname === `/${locale}`
  );

  const isExplicitPublic = publicPaths.some((path) => {
    if (pathname === path || pathname.startsWith(`${path}/`)) return true; // non-localized
    return routing.locales.some(
      (locale) =>
        pathname === `/${locale}${path}` ||
        pathname.startsWith(`/${locale}${path}/`)
    );
  });

  const isPublic = isLocaleRoot || isExplicitPublic;

  if (isPublic) {
    return response;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get: (name: string) => request.cookies.get(name)?.value,
        set: (name: string, value: string, options?: CookieOptions) => {
          // write refreshed tokens to the outgoing response
          response.cookies.set({
            name,
            value,
            ...options,
          } as never);
        },
        remove: (name: string, options?: CookieOptions) => {
          response.cookies.set({
            name,
            value: "",
            ...options,
            maxAge: 0,
          } as never);
        },
      },
    }
  );

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (isPublic) {
    return response;
  }

  // If user is not authenticated
  if (!session) {
    const currentLocale =
      routing.locales.find((locale) => pathname.startsWith(`/${locale}`)) ||
      routing.defaultLocale;

    const loginUrl = new URL(`/${currentLocale}/login`, origin);
    if (pathname) {
      loginUrl.searchParams.set("next", pathname + (search || ""));
    }

    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  // Match all pathnames except for
  // - … if they start with `/api`, `/trpc`, `/_next` or `/_vercel`
  // - … the ones containing a dot (e.g. `favicon.ico`)
  matcher: "/((?!api|trpc|_next|_vercel|.*\\..*).*)",
};
