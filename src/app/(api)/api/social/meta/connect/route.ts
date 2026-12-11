import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireSupabaseUser } from "@/lib/supabase/auth";
import { getMetaAuthorizationUrl } from "@/lib/social/meta";

export async function GET(request: Request) {
  const user = await requireSupabaseUser().catch(() => null);
  if (!user) return NextResponse.redirect(new URL("/login", request.url));

  try {
    const state = randomBytes(32).toString("base64url");
    const cookieStore = await cookies();
    cookieStore.set("meta_oauth_state", state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/social/meta/callback",
      maxAge: 600,
    });
    return NextResponse.redirect(getMetaAuthorizationUrl(state));
  } catch {
    return NextResponse.redirect(new URL("/social/connections?meta=setup_required", request.url));
  }
}