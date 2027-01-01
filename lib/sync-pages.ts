import { prisma } from "./db";
import { decryptToken, encryptToken } from "./crypto";
import { fetchUserPages } from "./meta";

/** Sinkronkan daftar Page dari Graph API untuk satu akun Facebook. */
export async function syncPagesForAccount(accountId: string, userId: string) {
  const account = await prisma.facebookAccount.findFirst({ where: { id: accountId, userId } });
  if (!account) throw new Error("Akun Facebook tidak ditemukan");
  const userToken = decryptToken(account.accessTokenEnc);
  const pages = await fetchUserPages(userToken);

  for (const page of pages) {
    await prisma.facebookPage.upsert({
      where: { facebookAccountId_pageId: { facebookAccountId: account.id, pageId: page.id } },
      create: {
        userId,
        facebookAccountId: account.id,
        pageId: page.id,
        name: page.name,
        category: page.category ?? null,
        pictureUrl: page.picture?.data?.url ?? null,
        accessTokenEnc: encryptToken(page.access_token),
        permissions: page.tasks ?? [],
      },
      update: {
        name: page.name,
        category: page.category ?? null,
        pictureUrl: page.picture?.data?.url ?? null,
        accessTokenEnc: encryptToken(page.access_token),
        permissions: page.tasks ?? [],
      },
    });
  }

  await prisma.facebookAccount.update({
    where: { id: account.id },
    data: { lastSyncedAt: new Date() },
  });

  return pages.length;
}
