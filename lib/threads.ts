import { appUrl, MetaApiError } from "./meta";

/**
 * Klien Threads API resmi Meta (terpisah dari Facebook Login).
 * - OAuth: https://threads.net/oauth/authorize
 * - API:   https://graph.threads.net (token dikirim via header Authorization,
 *   tidak pernah di URL log aplikasi, tidak pernah di-log).
 * Dokumentasi: https://developers.facebook.com/docs/threads
 */

export const THREADS_SCOPES = [
  "threads_basic",
  "threads_content_publish",
  "threads_manage_replies",
  "threads_read_replies",
] as const;

export function threadsRedirectUri() {
  return `${appUrl()}/api/threads/callback`;
}

export function threadsConfigured() {
  return Boolean(process.env.THREADS_APP_ID && process.env.THREADS_APP_SECRET);
}

function threadsBase() {
  const version = process.env.THREADS_GRAPH_VERSION;
  return version ? `https://graph.threads.net/${version}` : "https://graph.threads.net/v1.0";
}

async function parseThreadsResponse(res: Response) {
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || data.error) {
    const err = (data.error ?? {}) as { message?: string; code?: number; error_subcode?: number };
    throw new MetaApiError(
      err.message || `Threads API error (HTTP ${res.status})`,
      err.code,
      err.error_subcode,
    );
  }
  return data;
}

export async function threadsGet<T = Record<string, unknown>>(
  path: string,
  accessToken: string,
  params: Record<string, string> = {},
): Promise<T> {
  const url = new URL(`${threadsBase()}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  return parseThreadsResponse(res) as Promise<T>;
}

export async function threadsPostForm<T = Record<string, unknown>>(
  path: string,
  accessToken: string,
  fields: Record<string, string>,
): Promise<T> {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  const res = await fetch(`${threadsBase()}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form,
  });
  return parseThreadsResponse(res) as Promise<T>;
}

export interface ThreadsShortLivedToken {
  access_token: string;
  user_id: number | string;
}

/** Tukar authorization code -> short-lived Threads token (POST form). */
export async function exchangeThreadsCode(code: string): Promise<ThreadsShortLivedToken> {
  const appId = process.env.THREADS_APP_ID;
  const appSecret = process.env.THREADS_APP_SECRET;
  if (!appId || !appSecret) throw new Error("THREADS_APP_ID / THREADS_APP_SECRET belum diatur");
  const form = new FormData();
  form.set("client_id", appId);
  form.set("client_secret", appSecret);
  form.set("grant_type", "authorization_code");
  form.set("redirect_uri", threadsRedirectUri());
  form.set("code", code);
  const res = await fetch("https://graph.threads.net/oauth/access_token", {
    method: "POST",
    body: form,
    cache: "no-store",
  });
  return parseThreadsResponse(res) as Promise<unknown> as Promise<ThreadsShortLivedToken>;
}

/** Tukar short-lived -> long-lived Threads token (~60 hari). */
export async function exchangeThreadsLongLived(shortLivedToken: string) {
  const appSecret = process.env.THREADS_APP_SECRET;
  if (!appSecret) throw new Error("THREADS_APP_SECRET belum diatur");
  const url = new URL("https://graph.threads.net/access_token");
  url.searchParams.set("grant_type", "th_exchange_token");
  url.searchParams.set("client_secret", appSecret);
  url.searchParams.set("access_token", shortLivedToken);
  const res = await fetch(url, { cache: "no-store" });
  return parseThreadsResponse(res) as Promise<unknown> as Promise<{
    access_token: string;
    token_type?: string;
    expires_in?: number;
  }>;
}

export interface ThreadsProfile {
  id: string;
  username?: string;
  name?: string;
  threads_profile_picture_url?: string;
}

export async function fetchThreadsProfile(accessToken: string): Promise<ThreadsProfile> {
  return threadsGet<ThreadsProfile>("/me", accessToken, {
    fields: "id,username,name,threads_profile_picture_url",
  });
}
