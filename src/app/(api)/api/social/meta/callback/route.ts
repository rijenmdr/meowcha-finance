import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase/server";
import { requireSupabaseUser } from "@/lib/supabase/auth";
import { exchangeMetaCode, getMetaGrantedPermissions, getMetaPages } from "@/lib/social/meta";
import { encryptSocialToken } from "@/lib/social/token-crypto";

function safeStateMatch(expected: string | undefined, received: string | null): boolean {
  if (!expected || !received) return false;
  const left = Buffer.from(expected);
  const right = Buffer.from(received);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function GET(request: Request) {
  const user = await requireSupabaseUser().catch(() => null);
  if (!user) return NextResponse.redirect(new URL("/login", request.url));

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("meta_oauth_state")?.value;
  // The cookie was set with a scoped path, so the delete must name the same path.
  cookieStore.delete({ name: "meta_oauth_state", path: "/api/social/meta/callback" });

  const url = new URL(request.url);
  if (!safeStateMatch(expectedState, url.searchParams.get("state"))) {
    return NextResponse.redirect(new URL("/social/connections?meta=authorization_failed", request.url));
  }
  if (url.searchParams.has("error") || !url.searchParams.get("code")) {
    return NextResponse.redirect(new URL("/social/connections?meta=authorization_cancelled", request.url));
  }

  try {
    const token = await exchangeMetaCode(url.searchParams.get("code")!);
    const pages = await getMetaPages(token.access_token);
    const linkedPages = pages.filter((page) => page.instagram_business_account?.id);
    if (!linkedPages.length) {
      console.warn(`Meta returned ${pages.length} Page(s), none with a linked Instagram account`);
      if (!pages.length) console.warn("Granted permissions:", (await getMetaGrantedPermissions(token.access_token)).join(", "));
      return NextResponse.redirect(new URL("/social/connections?meta=instagram_required", request.url));
    }

    const { error } = await getSupabase().from("social_oauth_attempts").upsert({
      id: "meta",
      payload_encrypted: encryptSocialToken(JSON.stringify(linkedPages)),
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
    if (error) throw new Error(error.message);
    return NextResponse.redirect(new URL("/social/connections?meta=choose_page", request.url));
  } catch {
    return NextResponse.redirect(new URL("/social/connections?meta=connection_failed", request.url));
  }
}