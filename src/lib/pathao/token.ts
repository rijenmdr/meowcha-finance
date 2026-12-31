import "server-only";
import { createHash } from "node:crypto";
import { decryptSocialToken, encryptSocialToken } from "@/lib/social/token-crypto";
import { rpc } from "@/lib/supabase/rpc";
import { getSupabase } from "@/lib/supabase/server";
import { networkReason, PathaoError } from "./error";

// Each Pathao refresh token works once and returns the next one, so the chain
// lives in pathao_tokens. PATHAO_REFRESH_TOKEN only starts it (or restarts it,
// when the value changes).

const REFRESH_MARGIN_MS = 5 * 60 * 1000;
// Longer than two timed-out attempts, so a slow refresh keeps its claim.
const LOCK_SECONDS = 45;
const TIMEOUT_MS = 15 * 1000;
const WAIT_MS = 500;
const MAX_ATTEMPTS = 40;
const NETWORK_ATTEMPTS = 2;

interface TokenRow {
  seed_hash: string;
  refresh_token_encrypted: string;
  access_token_encrypted: string | null;
  access_expires_at: string | null;
}

interface RefreshResponse {
  api_token?: string;
  refresh_token?: string;
  expires_in?: number | string;
  refresh_token_expires_in?: number | string;
  message?: string;
}

interface RefreshedTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  refreshExpiresIn: number | null;
}

const table = () => getSupabase().from("pathao_tokens");
const isoIn = (ms: number) => new Date(Date.now() + ms).toISOString();

async function readRow(): Promise<TokenRow | null> {
  const { data, error } = await table()
    .select("seed_hash, refresh_token_encrypted, access_token_encrypted, access_expires_at")
    .eq("id", "pathao")
    .maybeSingle();
  if (error) throw new PathaoError(`Couldn't read the Pathao token: ${error.message}`);
  return data;
}

// The stored row, (re)started from PATHAO_REFRESH_TOKEN when that value is new.
async function readSeededRow(): Promise<TokenRow> {
  const row = await readRow();
  const seed = process.env.PATHAO_REFRESH_TOKEN?.trim();
  const seedHash = seed ? createHash("sha256").update(seed).digest("hex") : null;
  if (!seed || row?.seed_hash === seedHash) {
    if (!row) throw new PathaoError("PATHAO_REFRESH_TOKEN is not set.");
    return row;
  }
  const fresh = {
    id: "pathao",
    seed_hash: seedHash,
    refresh_token_encrypted: encryptSocialToken(seed),
    access_token_encrypted: null,
    access_expires_at: null,
    refresh_expires_at: null,
    refresh_lock_until: null,
  };
  // Conditional, so a request that already moved this chain on isn't overwritten.
  const { error } = row
    ? await table().update(fresh).eq("id", "pathao").eq("seed_hash", row.seed_hash)
    : await table().upsert(fresh, { ignoreDuplicates: true });
  if (error) throw new PathaoError(`Couldn't save the Pathao token: ${error.message}`);
  const seeded = await readRow();
  if (!seeded) throw new PathaoError("Couldn't save the Pathao token.");
  return seeded;
}

function usableToken(row: TokenRow, rejected: string | undefined): string | null {
  if (!row.access_token_encrypted || !row.access_expires_at) return null;
  if (Date.parse(row.access_expires_at) - REFRESH_MARGIN_MS <= Date.now()) return null;
  const token = decryptSocialToken(row.access_token_encrypted);
  return token === rejected ? null : token;
}

// The database makes sure only one request at a time can spend the refresh token.
async function claimRefresh(row: TokenRow): Promise<boolean> {
  return rpc<boolean>("claim_pathao_refresh", { p_refresh_token: row.refresh_token_encrypted, p_lock_seconds: LOCK_SECONDS });
}

async function postRefresh(url: string, refreshToken: string): Promise<Response> {
  let lastError: unknown;
  // A dropped connection or timeout hasn't rotated the token, so one retry is safe.
  for (let attempt = 1; attempt <= NETWORK_ATTEMPTS; attempt++) {
    try {
      return await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

async function requestRefresh(refreshToken: string) {
  const baseUrl = process.env.PATHAO_API_URL?.trim();
  if (!baseUrl) throw new PathaoError("PATHAO_API_URL is not set.");
  const response = await postRefresh(`${baseUrl}/v2/refresh-token`, refreshToken).catch((err) => {
    throw new PathaoError(`Couldn't reach Pathao to sign in (${networkReason(err, TIMEOUT_MS)}).`);
  });
  const body = (await response.json().catch(() => null)) as RefreshResponse | null;
  if (!response.ok || !body?.api_token || !body.refresh_token) {
    const reason = body?.message ?? `HTTP ${response.status}`;
    throw new PathaoError(`Pathao sign-in failed (${reason}). Generate a new key and update PATHAO_REFRESH_TOKEN.`);
  }
  const expiresIn = Number(body.expires_in);
  const refreshExpiresIn = Number(body.refresh_token_expires_in);
  return {
    accessToken: body.api_token,
    refreshToken: body.refresh_token,
    expiresIn: Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600,
    refreshExpiresIn: Number.isFinite(refreshExpiresIn) && refreshExpiresIn > 0 ? refreshExpiresIn : null,
  };
}

async function saveRefresh(previousEncrypted: string, tokens: RefreshedTokens): Promise<void> {
  const next = {
    access_token_encrypted: encryptSocialToken(tokens.accessToken),
    refresh_token_encrypted: encryptSocialToken(tokens.refreshToken),
    access_expires_at: isoIn(tokens.expiresIn * 1000),
    refresh_expires_at: tokens.refreshExpiresIn ? isoIn(tokens.refreshExpiresIn * 1000) : null,
    refresh_lock_until: null,
    updated_at: isoIn(0),
  };
  // Only replace the token we refreshed; a new PATHAO_REFRESH_TOKEN may have seeded the row since.
  for (let attempt = 1; attempt <= 3; attempt++) {
    const { data, error } = await table()
      .update(next)
      .eq("id", "pathao")
      .eq("refresh_token_encrypted", previousEncrypted)
      .select("id");
    if (!error) {
      if (data && data.length > 0) return;
      throw new PathaoError("The Pathao token changed while signing in. Try again.");
    }
    console.error("Failed to save the refreshed Pathao token", error.message);
  }
}

async function refresh(row: TokenRow): Promise<string> {
  const previousEncrypted = row.refresh_token_encrypted;
  let tokens: RefreshedTokens;
  try {
    tokens = await requestRefresh(decryptSocialToken(previousEncrypted));
  } catch (err) {
    // Only release our own claim; a finished refresh or new seed already moved the row on.
    await table()
      .update({ refresh_lock_until: null })
      .eq("id", "pathao")
      .eq("refresh_token_encrypted", previousEncrypted);
    throw err;
  }
  // The old refresh token is spent, so failing to save the new one breaks the chain.
  await saveRefresh(previousEncrypted, tokens);
  return tokens.accessToken;
}

// rejected is a token Pathao just answered 401 to, so it's replaced even if unexpired.
export async function getPathaoToken(rejected?: string): Promise<string> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const row = await readSeededRow();
    const token = usableToken(row, rejected);
    if (token) return token;
    if (await claimRefresh(row)) return refresh(row);
    await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
  }
  throw new PathaoError("Timed out waiting for the Pathao token.");
}
