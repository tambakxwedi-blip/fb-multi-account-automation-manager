import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/crypto";
import { FB_SCOPES, appUrl, facebookRedirectUri, graphVersion } from "@/lib/meta";

/**
 * Mulai Meta OAuth (Facebook Login) untuk menghubungkan satu akun Facebook.
 * State acak disimpan (hash-nya) untuk perlindungan CSRF pada callback.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(`${appUrl()}/login`);

  const appId = process.env.META_APP_ID;
  if (!appId || !process.env.META_APP_SECRET) {
    return NextResponse.redirect(`${appUrl()}/accounts?error=${encodeURIComponent("META_APP_ID / META_APP_SECRET belum diatur di server")}`);
  }

  const state = randomToken(32);
  await prisma.oAuthState.create({
    data: { userId: user.id, stateHash: sha256(state), expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
  });

  const url = new URL(`https://www.facebook.com/${graphVersion()}/dialog/oauth`);
  url.searchParams.set("client_id", appId);
  url.searchParams.set("redirect_uri", facebookRedirectUri());
  url.searchParams.set("state", state);
  url.searchParams.set("scope", FB_SCOPES.join(","));
  url.searchParams.set("response_type", "code");
  return NextResponse.redirect(url);
}
