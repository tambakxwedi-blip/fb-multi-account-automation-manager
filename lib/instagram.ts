import { prisma } from "./db";
import { decryptToken } from "./crypto";
import { graphGet, graphPostForm } from "./meta";

/**
 * Instagram Professional (Business/Creator) lewat Meta Graph API resmi.
 * Akun IG ditemukan dari Facebook Page terkait (instagram_business_account)
 * dan semua panggilan memakai Page Access Token terenkripsi milik Page itu.
 * Izin: instagram_basic, instagram_content_publish, instagram_manage_comments
 * (+ pages_show_list, pages_read_engagement). App Review Meta wajib untuk
 * akun di luar peran pengembang/penguji.
 */

interface IgBusinessAccountRef {
  instagram_business_account?: { id: string };
}

interface IgProfile {
  id: string;
  username?: string;
  name?: string;
  profile_picture_url?: string;
}

/**
 * Sinkronkan akun Instagram Professional untuk semua Page milik user
 * (atau satu akun Facebook bila facebookAccountId diberikan).
 * Page tanpa IG Professional terhubung dilewati.
 */
export async function syncInstagramAccounts(userId: string, facebookAccountId?: string) {
  const pages = await prisma.facebookPage.findMany({
    where: { userId, ...(facebookAccountId ? { facebookAccountId } : {}) },
    include: { facebookAccount: { select: { isActive: true } } },
  });

  let synced = 0;
  const errors: string[] = [];
  for (const page of pages) {
    if (!page.facebookAccount.isActive) continue;
    try {
      const pageToken = decryptToken(page.accessTokenEnc);
      const ref = await graphGet<IgBusinessAccountRef>(`/${page.pageId}`, pageToken, {
        fields: "instagram_business_account",
      });
      const igId = ref.instagram_business_account?.id;
      if (!igId) continue;

      const profile = await graphGet<IgProfile>(`/${igId}`, pageToken, {
        fields: "id,username,name,profile_picture_url",
      });
      if (!profile.username) continue;

      await prisma.instagramAccount.upsert({
        where: { facebookPageId: page.id },
        create: {
          userId,
          facebookAccountId: page.facebookAccountId,
          facebookPageId: page.id,
          igUserId: igId,
          username: profile.username,
          name: profile.name ?? null,
          profilePictureUrl: profile.profile_picture_url ?? null,
          isActive: true,
          lastSyncedAt: new Date(),
        },
        update: {
          facebookAccountId: page.facebookAccountId,
          igUserId: igId,
          username: profile.username,
          name: profile.name ?? null,
          profilePictureUrl: profile.profile_picture_url ?? null,
          lastSyncedAt: new Date(),
        },
      });
      synced += 1;
    } catch (err) {
      errors.push(
        `${page.name}: ${err instanceof Error ? err.message : "gagal memeriksa akun Instagram"}`,
      );
    }
  }
  return { synced, pageCount: pages.length, errors };
}

async function waitForContainer(containerId: string, pageToken: string) {
  // Video/Reels & carousel perlu waktu proses; cek status_code berkala.
  for (let attempt = 0; attempt < 30; attempt++) {
    const status = await graphGet<{ status_code?: string; status?: string }>(
      `/${containerId}`,
      pageToken,
      { fields: "status_code,status" },
    );
    if (status.status_code === "FINISHED") return;
    if (status.status_code === "ERROR" || status.status_code === "EXPIRED") {
      throw new Error(`Container media Instagram gagal diproses (${status.status || status.status_code})`);
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  throw new Error("Container media Instagram belum selesai diproses, akan dicoba lagi oleh antrean");
}

/**
 * Publikasikan satu posting ke akun Instagram Professional.
 * Alur resmi: buat container POST /{ig-user-id}/media, tunggu FINISHED
 * (video/carousel), lalu POST /{ig-user-id}/media_publish.
 * Media wajib URL publik yang bisa diakses server Meta.
 */
export async function publishToInstagram(params: {
  igUserId: string;
  pageToken: string;
  mediaType: "TEXT" | "IMAGE" | "VIDEO" | "CAROUSEL";
  caption: string;
  mediaUrls: string[];
  onContainer?: (containerId: string) => Promise<void>;
}): Promise<{ containerId: string; mediaId: string }> {
  const { igUserId, pageToken, mediaType, caption, mediaUrls } = params;
  if (mediaType === "TEXT") {
    throw new Error("Instagram tidak mendukung posting teks saja; gunakan gambar, video/Reels, atau carousel");
  }
  if (mediaUrls.length === 0) throw new Error("URL media publik wajib diisi untuk posting Instagram");

  let containerId: string;
  if (mediaType === "CAROUSEL") {
    if (mediaUrls.length < 2) throw new Error("Carousel Instagram membutuhkan minimal 2 URL media");
    const childIds: string[] = [];
    for (const url of mediaUrls.slice(0, 10)) {
      const isVideo = /\.(mp4|mov)(\?|$)/i.test(url);
      const child = await graphPostForm<{ id: string }>(`/${igUserId}/media`, pageToken, {
        is_carousel_item: "true",
        ...(isVideo ? { media_type: "VIDEO", video_url: url } : { image_url: url }),
      });
      childIds.push(child.id);
    }
    const parent = await graphPostForm<{ id: string }>(`/${igUserId}/media`, pageToken, {
      media_type: "CAROUSEL",
      children: childIds.join(","),
      caption,
    });
    containerId = parent.id;
  } else if (mediaType === "VIDEO") {
    const container = await graphPostForm<{ id: string }>(`/${igUserId}/media`, pageToken, {
      media_type: "REELS",
      video_url: mediaUrls[0],
      caption,
    });
    containerId = container.id;
  } else {
    const container = await graphPostForm<{ id: string }>(`/${igUserId}/media`, pageToken, {
      image_url: mediaUrls[0],
      caption,
    });
    containerId = container.id;
  }

  await params.onContainer?.(containerId);
  if (mediaType !== "IMAGE") await waitForContainer(containerId, pageToken);

  const published = await graphPostForm<{ id: string }>(`/${igUserId}/media_publish`, pageToken, {
    creation_id: containerId,
  });
  return { containerId, mediaId: published.id };
}
