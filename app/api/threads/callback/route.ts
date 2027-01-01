import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { encryptToken, sha256 } from "@/lib/crypto";
import { appUrl } from "@/lib/meta";
import {
  THREADS_SCOPES,
  exchangeThreadsCode,
  exchangeThreadsLongLived,
  fetchThreadsProfile,
} from "@/lib/threads";
import { audit } from "@/lib/audit";

function fail(message: string) {
  return NextResponse.redirect(`${appUrl()}/threads?error=${encodeURIComponent(message)}`);
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(`${appUrl()}/login`);

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (oauthError) return fail(`Threads menolak otorisasi: ${oauthError}`);
  if (!code || !state) return fail("Callback OAuth Threads tidak lengkap");

  const stateRow = await prisma.oAuthState.findUnique({ where: { stateHash: sha256(state) } });
  if (
    !stateRow ||
    stateRow.provider !== "threads" ||
    stateRow.userId !== user.id ||
    stateRow.expiresAt < new Date()
  ) {
    return fail("State OAuth Threads tidak valid atau kedaluwarsa, coba hubungkan lagi");
  }
  await prisma.oAuthState.delete({ where: { id: stateRow.id } });

  try {
    // Threads menambahkan "#_" di akhir code pada sebagian alur redirect.
    const cleanCode = code.replace(/#_$/, "");
    const shortLived = await exchangeThreadsCode(cleanCode);
    const longLived = await exchangeThreadsLongLived(shortLived.access_token);
    const token = longLived.access_token;
    const tokenExpiresAt = longLived.expires_in
      ? new Date(Date.now() + longLived.expires_in * 1000)
      : null;

    const profile = await fetchThreadsProfile(token);
    const threadsUserId = String(profile.id || shortLived.user_id);
    const username = profile.username || threadsUserId;

    const account = await prisma.threadsAccount.upsert({
      where: { userId_threadsUserId: { userId: user.id, threadsUserId } },
      create: {
        userId: user.id,
        threadsUserId,
        username,
        name: profile.name ?? null,
        profilePictureUrl: profile.threads_profile_picture_url ?? null,
        accessTokenEnc: encryptToken(token),
        tokenExpiresAt,
        scopes: [...THREADS_SCOPES],
        isActive: true,
        lastSyncedAt: new Date(),
      },
      update: {
        username,
        name: profile.name ?? null,
        profilePictureUrl: profile.threads_profile_picture_url ?? null,
        accessTokenEnc: encryptToken(token),
        tokenExpiresAt,
        scopes: [...THREADS_SCOPES],
        isActive: true,
        lastSyncedAt: new Date(),
      },
    });

    await audit({
      userId: user.id,
      action: "threads.connected",
      entity: "ThreadsAccount",
      entityId: account.id,
      metadata: { threadsUserId, username },
    });

    return NextResponse.redirect(`${appUrl()}/threads?connected=${encodeURIComponent(username)}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menghubungkan akun Threads";
    return fail(message);
  }
}
