import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { encryptToken, sha256 } from "@/lib/crypto";
import {
  appUrl,
  debugToken,
  exchangeCodeForToken,
  exchangeForLongLivedToken,
  graphGet,
} from "@/lib/meta";
import { syncPagesForAccount } from "@/lib/sync-pages";
import { audit } from "@/lib/audit";

function fail(message: string) {
  return NextResponse.redirect(`${appUrl()}/accounts?error=${encodeURIComponent(message)}`);
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(`${appUrl()}/login`);

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (oauthError) return fail(`Facebook menolak otorisasi: ${oauthError}`);
  if (!code || !state) return fail("Callback OAuth tidak lengkap");

  // Verifikasi state CSRF (sekali pakai, terikat user yang login).
  const stateRow = await prisma.oAuthState.findUnique({ where: { stateHash: sha256(state) } });
  if (!stateRow || stateRow.userId !== user.id || stateRow.expiresAt < new Date()) {
    return fail("State OAuth tidak valid atau kedaluwarsa, coba hubungkan lagi");
  }
  await prisma.oAuthState.delete({ where: { id: stateRow.id } });

  try {
    const shortLived = await exchangeCodeForToken(code);
    const longLived = await exchangeForLongLivedToken(shortLived.access_token);
    const token = longLived.access_token;

    const me = await graphGet<{
      id: string;
      name: string;
      email?: string;
      picture?: { data?: { url?: string } };
    }>("/me", token, { fields: "id,name,email,picture{url}" });

    let tokenExpiresAt: Date | null = null;
    let scopes: string[] = [];
    try {
      const debug = await debugToken(token);
      scopes = debug.data.scopes ?? [];
      if (debug.data.expires_at && debug.data.expires_at > 0) {
        tokenExpiresAt = new Date(debug.data.expires_at * 1000);
      }
    } catch {
      if (longLived.expires_in) tokenExpiresAt = new Date(Date.now() + longLived.expires_in * 1000);
    }

    const account = await prisma.facebookAccount.upsert({
      where: { userId_fbUserId: { userId: user.id, fbUserId: me.id } },
      create: {
        userId: user.id,
        fbUserId: me.id,
        name: me.name,
        email: me.email ?? null,
        pictureUrl: me.picture?.data?.url ?? null,
        accessTokenEnc: encryptToken(token),
        tokenExpiresAt,
        scopes,
        isActive: true,
      },
      update: {
        name: me.name,
        email: me.email ?? null,
        pictureUrl: me.picture?.data?.url ?? null,
        accessTokenEnc: encryptToken(token),
        tokenExpiresAt,
        scopes,
        isActive: true,
      },
    });

    const pageCount = await syncPagesForAccount(account.id, user.id);
    await audit({
      userId: user.id,
      facebookAccountId: account.id,
      action: "facebook.connected",
      entity: "FacebookAccount",
      entityId: account.id,
      metadata: { fbUserId: me.id, name: me.name, pageCount },
    });

    return NextResponse.redirect(`${appUrl()}/accounts?connected=${encodeURIComponent(me.name)}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menghubungkan akun Facebook";
    return fail(message);
  }
}
