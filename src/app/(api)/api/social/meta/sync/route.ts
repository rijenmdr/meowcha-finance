import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { syncMetaAnalytics } from "@/lib/social/analytics";

function hasValidCronSecret(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header?.startsWith("Bearer ")) return false;
  const received = Buffer.from(header.slice(7));
  const expected = Buffer.from(secret);
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export async function GET(request: Request) {
  if (!hasValidCronSecret(request.headers.get("authorization"))) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    await syncMetaAnalytics();
    return NextResponse.json({ synced: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ synced: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}