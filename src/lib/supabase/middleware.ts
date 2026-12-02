import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

type CookieToSet = { name: string; value: string; options?: CookieOptions };

function getRootDomain(): string {
  return (process.env.NEXT_PUBLIC_ROOT_DOMAIN || "localhost:3000")
    .toLowerCase()
    .split(":")[0];
}

function isCustomProductionDomain(hostHeader: string | null): boolean {
  if (!hostHeader) return false;
  const host = hostHeader.toLowerCase().split(":")[0];
  const root = getRootDomain();
  return (
    root !== "localhost" &&
    root !== "127.0.0.1" &&
    !root.endsWith(".vercel.app") &&
    !host.endsWith(".vercel.app") &&
    host !== "localhost" &&
    host !== "127.0.0.1"
  );
}

function extractSubdomain(hostHeader: string | null): string | null {
  if (!hostHeader) return null;
  const host = hostHeader.toLowerCase().split(":")[0];
  const rootDomain = getRootDomain();

  // Ignore bare root domain, www, IP addresses, or Vercel preview URLs
  if (
    host === rootDomain ||
    host === `www.${rootDomain}` ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.endsWith(".vercel.app")
  ) {
    return null;
  }

  // Support <sub>.localhost (local dev) and <sub>.<rootDomain> (production)
  if (host.endsWith(".localhost")) {
    const sub = host.slice(0, -".localhost".length);
    return sub && !sub.includes(".") && sub !== "www" ? sub : null;
  }

  if (host.endsWith(`.${rootDomain}`)) {
    const sub = host.slice(0, -(rootDomain.length + 1));
    return sub && !sub.includes(".") && sub !== "www" ? sub : null;
  }

  return null;
}

const RESERVED_SUBDOMAINS = new Set(["admin", "partners"]);

function isDedicatedVercelAdminHost(hostHeader: string | null): boolean {
  if (!hostHeader) return false;
  const host = hostHeader.toLowerCase().split(":")[0];
  return host === "admin-stayside.vercel.app" || (host.startsWith("admin-") && host.endsWith(".vercel.app"));
}

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const hostHeader = request.headers.get("host");
  const hostOnly = (hostHeader || "").toLowerCase().split(":")[0];
  const subdomain = extractSubdomain(hostHeader);
  const rootDomain = getRootDomain();
  const isCustomProd = isCustomProductionDomain(hostHeader);
  const isVercelAdminHost = isDedicatedVercelAdminHost(hostHeader);

  const isAdminSubdomain = subdomain === "admin" || isVercelAdminHost;
  const isPartnerSubdomain = subdomain === "partners";

  // 1. Hotel one-pager wildcard subdomains (<slug>.<ROOT_DOMAIN> -> /sites/<slug>)
  if (
    subdomain &&
    !RESERVED_SUBDOMAINS.has(subdomain) &&
    !pathname.startsWith("/sites/") &&
    !pathname.startsWith("/api/") &&
    !pathname.startsWith("/_next/")
  ) {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = `/sites/${subdomain}`;
    return NextResponse.rewrite(rewriteUrl);
  }

  // 2. Force /admin onto admin.<rootDomain> (custom domain) or admin-stayside.vercel.app (Vercel)
  if (
    !isAdminSubdomain &&
    (pathname === "/admin" || pathname.startsWith("/admin/"))
  ) {
    if (isCustomProd) {
      const target = new URL(request.url);
      target.hostname = `admin.${rootDomain}`;
      target.pathname = pathname === "/admin" ? "/" : pathname;
      return NextResponse.redirect(target);
    }
    if (hostOnly === "stayside-mu.vercel.app") {
      const target = new URL(request.url);
      target.hostname = "admin-stayside.vercel.app";
      target.pathname = pathname === "/admin" ? "/" : pathname;
      return NextResponse.redirect(target);
    }
  }

  // Determine effective route when visiting admin.<domain> or partners.<domain>
  const isAuthOrApi =
    pathname.startsWith("/login") ||
    pathname.startsWith("/signup") ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_next/");

  const effectivePathname =
    isAdminSubdomain && !isAuthOrApi && !pathname.startsWith("/admin")
      ? `/admin${pathname === "/" ? "" : pathname}`
      : isPartnerSubdomain &&
        !isAuthOrApi &&
        !pathname.startsWith("/hotel") &&
        !pathname.startsWith("/host") &&
        !pathname.startsWith("/messages")
      ? `/hotel${pathname === "/" ? "" : pathname}`
      : pathname;

  let supabaseResponse =
    effectivePathname !== pathname
      ? NextResponse.rewrite(
          new URL(
            `${effectivePathname}${request.nextUrl.search}`,
            request.url
          )
        )
      : NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse =
            effectivePathname !== pathname
              ? NextResponse.rewrite(
                  new URL(
                    `${effectivePathname}${request.nextUrl.search}`,
                    request.url
                  )
                )
              : NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isHotelRoute =
    effectivePathname === "/hotel" || effectivePathname.startsWith("/hotel/");
  const isHostRoute =
    effectivePathname === "/host" || effectivePathname.startsWith("/host/");
  const isPartnerRoute = isHotelRoute || isHostRoute;
  const isAdminRoute =
    effectivePathname === "/admin" || effectivePathname.startsWith("/admin/");

  if ((isPartnerRoute || isAdminRoute) && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", effectivePathname);
    return NextResponse.redirect(loginUrl);
  }

  if (user && (isPartnerRoute || isAdminRoute)) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

    const role = profile?.role;

    if (isAdminRoute && role !== "super_admin") {
      if (isAdminSubdomain && isCustomProd) {
        return NextResponse.redirect(new URL(`https://${rootDomain}/`));
      }
      if (isVercelAdminHost) {
        return NextResponse.redirect(new URL("https://stayside-mu.vercel.app/"));
      }
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = role === "hotel_admin" ? "/hotel" : "/";
      return NextResponse.redirect(redirectUrl);
    }

    if (isPartnerRoute && role === "super_admin") {
      if (isCustomProd) {
        return NextResponse.redirect(new URL(`https://admin.${rootDomain}/`));
      }
      if (hostOnly === "stayside-mu.vercel.app") {
        return NextResponse.redirect(new URL("https://admin-stayside.vercel.app/"));
      }
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/admin";
      return NextResponse.redirect(redirectUrl);
    }

    if (isPartnerRoute && role !== "hotel_admin") {
      if (isPartnerSubdomain && isCustomProd) {
        return NextResponse.redirect(new URL(`https://${rootDomain}/`));
      }
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/";
      return NextResponse.redirect(redirectUrl);
    }
  }

  return supabaseResponse;
}
