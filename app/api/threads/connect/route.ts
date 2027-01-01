import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/crypto";
import { appUrl } from "@/lib/meta";
import { THREADS_SCOPES, threadsConfigured, threadsRedirectUri } from "@/lib/threads";

/**
 * Mulai OAuth Threads resmi untuk menghubungkan satu akun Threads.
 * State acak disimpan (hash-nya, provider "threads") untuk CSRF callback.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(`${appUrl()}/login`);

  if (!threadsConfigured()) {
    return NextResponse.redirect(
      `${appUrl()}/threads?error=${encodeURIComponent("THREADS_APP_ID / THREADS_APP_SECRET belum diatur di server")}`,
    );
  }

  const state = randomToken(32);
  await prisma.oAuthState.create({
    data: {
      userId: user.id,
      provider: "threads",
      stateHash: sha256(state),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    },
  });

  const url = new URL("https://threads.net/oauth/authorize");
  url.searchParams.set("client_id", process.env.THREADS_APP_ID as string);
  url.searchParams.set("redirect_uri", threadsRedirectUri());
  url.searchParams.set("scope", THREADS_SCOPES.join(","));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  return NextResponse.redirect(url);
}
