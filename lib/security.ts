import { NextResponse } from "next/server";

/** CSRF: mutasi API wajib membawa header x-csrf-token yang sama dengan cookie csrf_token
 *  (double-submit), dan Origin (bila ada) harus same-origin. */
export function verifyCsrf(req: Request): NextResponse | null {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return null;
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      const host = req.headers.get("host");
      if (host && originHost !== host) {
        return NextResponse.json({ error: "Origin tidak valid" }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "Origin tidak valid" }, { status: 403 });
    }
  }
  const cookieHeader = req.headers.get("cookie") ?? "";
  const match = cookieHeader.match(/(?:^|;\s*)csrf_token=([^;]+)/);
  const cookieToken = match ? decodeURIComponent(match[1]) : null;
  const headerToken = req.headers.get("x-csrf-token");
  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    return NextResponse.json({ error: "Token CSRF tidak valid" }, { status: 403 });
  }
  return null;
}

/** Rate limit in-memory sederhana per IP + bucket. Untuk skala besar gunakan Redis. */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(req: Request, bucket: string, limit: number, windowMs: number): NextResponse | null {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return null;
  }
  entry.count += 1;
  if (entry.count > limit) {
    return NextResponse.json(
      { error: "Terlalu banyak permintaan, coba lagi nanti" },
      { status: 429, headers: { "Retry-After": String(Math.ceil((entry.resetAt - now) / 1000)) } },
    );
  }
  return null;
}
