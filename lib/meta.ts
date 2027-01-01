/**
 * Klien Meta Graph API resmi.
 * - Hanya OAuth resmi (Facebook Login), tanpa cookie mentah / bypass.
 * - Token dikirim lewat header Authorization, tidak pernah di URL log aplikasi.
 */

export const FB_SCOPES = [
  "public_profile",
  "email",
  "pages_show_list",
  "pages_manage_posts",
  "pages_read_engagement",
  // Membalas komentar sebagai Page (auto-komentar AI). Membutuhkan App Review Meta.
  "pages_manage_engagement",
  // Instagram Professional yang terhubung ke Page. Menambah scope ini membuat
  // Facebook meminta persetujuan ulang saat akun dihubungkan kembali (reconnect).
  // Semua izin Instagram membutuhkan App Review Meta untuk akun publik.
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_comments",
] as const;

export function graphVersion() {
  return process.env.META_GRAPH_VERSION || "v23.0";
}

export function graphBase() {
  return `https://graph.facebook.com/${graphVersion()}`;
}

export function appUrl() {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

export function facebookRedirectUri() {
  return `${appUrl()}/api/facebook/callback`;
}

export class MetaApiError extends Error {
  code?: number;
  subcode?: number;
  constructor(message: string, code?: number, subcode?: number) {
    super(message);
    this.code = code;
    this.subcode = subcode;
  }
}

async function parseGraphResponse(res: Response) {
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || data.error) {
    const err = (data.error ?? {}) as { message?: string; code?: number; error_subcode?: number };
    throw new MetaApiError(err.message || `Graph API error (HTTP ${res.status})`, err.code, err.error_subcode);
  }
  return data;
}

export async function graphGet<T = Record<string, unknown>>(
  path: string,
  accessToken: string,
  params: Record<string, string> = {},
): Promise<T> {
  const url = new URL(`${graphBase()}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  return parseGraphResponse(res) as Promise<T>;
}

export async function graphPostForm<T = Record<string, unknown>>(
  path: string,
  accessToken: string,
  fields: Record<string, string>,
  file?: { field: string; blob: Blob; filename: string },
): Promise<T> {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  if (file) form.set(file.field, file.blob, file.filename);
  const res = await fetch(`${graphBase()}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form,
  });
  return parseGraphResponse(res) as Promise<T>;
}

export async function graphDelete(path: string, accessToken: string) {
  const res = await fetch(`${graphBase()}${path}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseGraphResponse(res);
}

/** Tukar authorization code -> short-lived user token. */
export async function exchangeCodeForToken(code: string) {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) throw new Error("META_APP_ID / META_APP_SECRET belum diatur");
  const url = new URL(`${graphBase()}/oauth/access_token`);
  url.searchParams.set("client_id", appId);
  url.searchParams.set("client_secret", appSecret);
  url.searchParams.set("redirect_uri", facebookRedirectUri());
  url.searchParams.set("code", code);
  const res = await fetch(url, { cache: "no-store" });
  return parseGraphResponse(res) as Promise<{ access_token: string; token_type: string; expires_in?: number }>;
}

/** Tukar short-lived -> long-lived user token (~60 hari). */
export async function exchangeForLongLivedToken(shortLivedToken: string) {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) throw new Error("META_APP_ID / META_APP_SECRET belum diatur");
  const url = new URL(`${graphBase()}/oauth/access_token`);
  url.searchParams.set("grant_type", "fb_exchange_token");
  url.searchParams.set("client_id", appId);
  url.searchParams.set("client_secret", appSecret);
  url.searchParams.set("fb_exchange_token", shortLivedToken);
  const res = await fetch(url, { cache: "no-store" });
  return parseGraphResponse(res) as Promise<{ access_token: string; token_type: string; expires_in?: number }>;
}

export interface DebugTokenResult {
  data: {
    is_valid: boolean;
    expires_at?: number; // epoch detik, 0 = tidak kedaluwarsa
    scopes?: string[];
    user_id?: string;
  };
}

export async function debugToken(inputToken: string): Promise<DebugTokenResult> {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) throw new Error("META_APP_ID / META_APP_SECRET belum diatur");
  const url = new URL(`${graphBase()}/debug_token`);
  url.searchParams.set("input_token", inputToken);
  url.searchParams.set("access_token", `${appId}|${appSecret}`);
  const res = await fetch(url, { cache: "no-store" });
  return parseGraphResponse(res) as Promise<unknown> as Promise<DebugTokenResult>;
}

export interface GraphPage {
  id: string;
  name: string;
  access_token: string;
  category?: string;
  tasks?: string[];
  picture?: { data?: { url?: string } };
}

/** Ambil semua Page yang dikelola user (mengikuti pagination cursor). */
export async function fetchUserPages(userToken: string): Promise<GraphPage[]> {
  const pages: GraphPage[] = [];
  let path = "/me/accounts";
  let params: Record<string, string> = {
    fields: "id,name,access_token,category,tasks,picture{url}",
    limit: "100",
  };
  for (let guard = 0; guard < 20; guard++) {
    const data = await graphGet<{ data: GraphPage[]; paging?: { cursors?: { after?: string }; next?: string } }>(
      path,
      userToken,
      params,
    );
    pages.push(...(data.data ?? []));
    const after = data.paging?.cursors?.after;
    if (!data.paging?.next || !after) break;
    params = { ...params, after };
    path = "/me/accounts";
  }
  return pages;
}
