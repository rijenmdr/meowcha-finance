import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

const META_API_VERSION = process.env.META_GRAPH_API_VERSION ?? "v27.0";
const META_SCOPES = [
  "pages_show_list",
  "business_management",
  "pages_read_engagement",
  "pages_manage_metadata",
  "pages_messaging",
  "read_insights",
  "instagram_basic",
  "instagram_manage_messages",
  "instagram_manage_insights",
];

interface MetaTokenResponse {
  access_token: string;
  expires_in?: number;
}

export interface MetaPageAsset {
  id: string;
  name: string;
  access_token: string;
  instagram_business_account?: { id: string; username?: string };
}

export class MetaReauthenticationRequiredError extends Error {
  constructor() {
    super("Meta access expired. Reconnect the account.");
  }
}

function getMetaConfig() {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  const redirectUri = process.env.META_REDIRECT_URI;

  if (!appId || !appSecret || !redirectUri) {
    throw new Error("Meta integration is not configured");
  }

  return { appId, appSecret, redirectUri };
}


export function getMetaAuthorizationUrl(state: string): string {
  const { appId, redirectUri } = getMetaConfig();
  const url = new URL(`https://www.facebook.com/${META_API_VERSION}/dialog/oauth`);
  url.searchParams.set("client_id", appId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", META_SCOPES.join(","));
  url.searchParams.set("state", state);
  return url.toString();
}

async function graphGet<T>(path: string, params: URLSearchParams): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${META_API_VERSION}/${path}`);
  url.search = params.toString();

  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error("Meta API request failed");
  return (await response.json()) as T;
}

export async function exchangeMetaCode(code: string): Promise<MetaTokenResponse> {
  const { appId, appSecret, redirectUri } = getMetaConfig();
  const params = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: redirectUri,
    code,
  });
  const token = await graphGet<MetaTokenResponse>("oauth/access_token", params);
  if (!token.access_token) throw new Error("Meta did not return an access token");

  const longLivedParams = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: appId,
    client_secret: appSecret,
    fb_exchange_token: token.access_token,
  });
  const longLivedToken = await graphGet<MetaTokenResponse>("oauth/access_token", longLivedParams);
  if (!longLivedToken.access_token) throw new Error("Meta did not return a long-lived access token");
  return longLivedToken;
}

export async function getMetaGrantedPermissions(userAccessToken: string): Promise<string[]> {
  const result = await graphGet<{ data?: { permission: string; status: string }[] }>(
    "me/permissions",
    new URLSearchParams({ access_token: userAccessToken }),
  );
  return (result.data ?? []).map((item) => `${item.permission}:${item.status}`);
}

export async function getMetaPages(userAccessToken: string): Promise<MetaPageAsset[]> {
  const params = new URLSearchParams({
    fields: "id,name,access_token,instagram_business_account{id,username},connected_instagram_account{id,username}",
    access_token: userAccessToken,
  });
  const result = await graphGet<{ data?: (MetaPageAsset & { connected_instagram_account?: MetaPageAsset["instagram_business_account"] })[] }>("me/accounts", params);
  // Pages linked from Page settings may only expose connected_instagram_account.
  return (result.data ?? [])
    .filter((page) => page.id && page.name && page.access_token)
    .map(({ connected_instagram_account, ...page }) => ({
      ...page,
      instagram_business_account: page.instagram_business_account ?? connected_instagram_account,
    }));
}

export async function sendMetaTextReply(
  pageId: string,
  recipientId: string,
  text: string,
  pageAccessToken: string,
): Promise<string> {
  const url = new URL(`https://graph.facebook.com/${META_API_VERSION}/${pageId}/messages`);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${pageAccessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      recipient: { id: recipientId },
      messaging_type: "RESPONSE",
      message: { text },
    }),
    cache: "no-store",
  });
  const result = (await response.json().catch(() => null)) as
    | { message_id?: string; error?: { code?: number } }
    | null;

  if (!response.ok) {
    if (result?.error?.code === 190) throw new MetaReauthenticationRequiredError();
    throw new Error("Meta could not send the reply");
  }
  if (!result?.message_id) throw new Error("Meta did not confirm the reply");
  return result.message_id;
}

export async function subscribeMetaPage(pageId: string, pageAccessToken: string): Promise<void> {
  const url = new URL(`https://graph.facebook.com/${META_API_VERSION}/${pageId}/subscribed_apps`);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${pageAccessToken}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ subscribed_fields: "messages,messaging_postbacks,messaging_seen" }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Meta webhook subscription failed");
}

export function isMetaConfigured(): boolean {
  return Boolean(
    process.env.META_APP_ID &&
      process.env.META_APP_SECRET &&
      process.env.META_REDIRECT_URI &&
      process.env.SOCIAL_TOKEN_ENCRYPTION_KEY,
  );
}

export function verifyMetaWebhookSignature(body: string, signature: string | null): boolean {
  const secret = process.env.META_APP_SECRET;
  if (!secret || !signature?.startsWith("sha256=")) return false;

  const received = Buffer.from(signature.slice(7), "hex");
  const expected = createHmac("sha256", secret).update(body).digest();
  return received.length === expected.length && timingSafeEqual(received, expected);
}