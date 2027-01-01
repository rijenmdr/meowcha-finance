import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { DEVICE_COOKIE } from "@/constants/notification";

function getAuthEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set");
  }

  return { url, anonKey };
}

// The device cookie identifies this browser tab's device for self-action
// suppression: writes from it stamp origin_device_id, so its own push and
// live toast are skipped while the feed still records the event.
function withDeviceCookie(req: NextRequest, response: NextResponse) {
  if (req.cookies.get(DEVICE_COOKIE)) return response;
  response.cookies.set(DEVICE_COOKIE, crypto.randomUUID(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365 * 2,
    path: "/",
  });
  return response;
}

// Meta's app review fetches these without a session.
const PUBLIC_PATHS = ["/privacy", "/data-deletion"];

export default async function proxy(req: NextRequest) {
  if (PUBLIC_PATHS.includes(req.nextUrl.pathname)) return NextResponse.next();

  const { url, anonKey } = getAuthEnv();
  const response = NextResponse.next();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return req.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  // Verify the JWT locally when possible (getClaims) instead of a network call on every request.
  const { data } = await supabase.auth.getClaims();
  const email = data?.claims?.email;
  const isLoggedIn = typeof email === "string" && !!email && (!process.env.ADMIN_EMAIL || email.toLowerCase() === process.env.ADMIN_EMAIL.trim().toLowerCase());
  const isLoginPage = req.nextUrl.pathname === "/login";

  if (isLoginPage) {
    if (isLoggedIn) {
      return withDeviceCookie(req, NextResponse.redirect(new URL("/overview", req.url)));
    }
    return withDeviceCookie(req, response);
  }

  if (!isLoggedIn) {
    return withDeviceCookie(req, NextResponse.redirect(new URL("/login", req.url)));
  }

  return withDeviceCookie(req, response);
}

export const config = {
  // The manifest, service worker and icons are fetched without cookies, so they must skip the login gate.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|offline.html|icons/|logo/|icon.png|apple-icon.png).*)"],
};
