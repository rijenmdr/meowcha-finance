import "server-only";
import { cookies } from "next/headers";
import { DEVICE_COOKIE } from "@/constants/notification";

const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

export function isDeviceId(value: unknown): value is string {
  return typeof value === "string" && DEVICE_ID_PATTERN.test(value);
}

export async function getDeviceId(): Promise<string | null> {
  const value = (await cookies()).get(DEVICE_COOKIE)?.value;
  return isDeviceId(value) ? value : null;
}

// Writes called before the proxy's cookie has reached the client (or with
// cookies cleared) still get a stable id for self-action suppression.
export async function ensureDeviceId(): Promise<string> {
  const store = await cookies();
  const existing = store.get(DEVICE_COOKIE)?.value;
  if (isDeviceId(existing)) return existing;

  const id = crypto.randomUUID();
  store.set(DEVICE_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365 * 2,
    path: "/",
  });
  return id;
}
