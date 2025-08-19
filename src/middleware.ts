// middleware.ts
import { createMiddlewareClient } from "@supabase/auth-helpers-nextjs";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import createIntlMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

const intlMiddleware = createIntlMiddleware(routing);

export async function middleware(request: NextRequest) {
  const intlResponse = intlMiddleware(request);
  const response =
    intlResponse instanceof NextResponse ? intlResponse : NextResponse.next();

  const pathname = request.nextUrl.pathname;

  // Locale-aware public routes
  const publicPaths = ["/", "/login", "/register-admin"];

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

  const supabase = createMiddlewareClient({ req: request, res: response });

  const {
    data: { session },
  } = await supabase.auth.getSession();

  // If user is not authenticated
  if (!session) {
    const currentLocale =
      routing.locales.find((locale) => pathname.startsWith(`/${locale}`)) ||
      routing.defaultLocale;

    return NextResponse.redirect(
      new URL(`/${currentLocale}/login`, request.url)
    );
  }

  return response;
}

export const config = {
  // Match all pathnames except for
  // - … if they start with `/api`, `/trpc`, `/_next` or `/_vercel`
  // - … the ones containing a dot (e.g. `favicon.ico`)
  matcher: "/((?!api|trpc|_next|_vercel|.*\\..*).*)",
};
