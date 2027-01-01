import { prisma } from "./db";
import { decryptToken } from "./crypto";
import { publishToInstagram } from "./instagram";
import { threadsPostForm } from "./threads";
import { audit } from "./audit";

/**
 * Publikasi posting Instagram & Threads lewat API resmi Meta.
 * Media wajib URL publik (server Meta mengambil file dari URL itu).
 * Retry ditangani BullMQ; target yang sudah sukses tidak diulang.
 */

async function publishToThreads(params: {
  threadsUserId: string;
  accessToken: string;
  mediaType: "TEXT" | "IMAGE" | "VIDEO" | "CAROUSEL";
  caption: string;
  mediaUrls: string[];
  onContainer?: (containerId: string) => Promise<void>;
}): Promise<{ containerId: string; postId: string }> {
  const { threadsUserId, accessToken, mediaType, caption, mediaUrls } = params;
  if (mediaType === "CAROUSEL") {
    throw new Error("Carousel Threads belum didukung; gunakan teks, gambar, atau video");
  }
  if (mediaType !== "TEXT" && mediaUrls.length === 0) {
    throw new Error("URL media publik wajib diisi untuk posting gambar/video Threads");
  }

  const fields: Record<string, string> = { text: caption };
  if (mediaType === "IMAGE") {
    fields.media_type = "IMAGE";
    fields.image_url = mediaUrls[0];
  } else if (mediaType === "VIDEO") {
    fields.media_type = "VIDEO";
    fields.video_url = mediaUrls[0];
  } else {
    fields.media_type = "TEXT";
  }

  // Alur resmi Threads: buat container lalu publish.
  const container = await threadsPostForm<{ id: string }>(
    `/${threadsUserId}/threads`,
    accessToken,
    fields,
  );
  await params.onContainer?.(container.id);
  // Meta menyarankan jeda singkat agar container video selesai diproses.
  if (mediaType === "VIDEO") await new Promise((resolve) => setTimeout(resolve, 30_000));

  const published = await threadsPostForm<{ id: string }>(
    `/${threadsUserId}/threads_publish`,
    accessToken,
    { creation_id: container.id },
  );
  return { containerId: container.id, postId: published.id };
}

export async function publishSocialPost(socialPostId: string, isFinalAttempt: boolean) {
  const post = await prisma.socialPost.findUnique({
    where: { id: socialPostId },
    include: {
      targets: {
        include: {
          instagramAccount: {
            include: { facebookPage: true, facebookAccount: { select: { isActive: true } } },
          },
          threadsAccount: true,
        },
      },
    },
  });
  if (!post) return { skipped: true };
  if (post.status === "CANCELLED" || post.status === "PUBLISHED") return { skipped: true };

  await prisma.socialPost.update({ where: { id: socialPostId }, data: { status: "PUBLISHING" } });

  let failures = 0;
  for (const target of post.targets) {
    if (target.status === "SUCCESS") continue;
    try {
      await prisma.socialPostTarget.update({
        where: { id: target.id },
        data: { status: "PUBLISHING", attempts: { increment: 1 } },
      });

      let remotePostId: string;
      let accountLabel: string;
      if (post.platform === "INSTAGRAM") {
        const ig = target.instagramAccount;
        if (!ig) throw new Error("Target akun Instagram tidak ditemukan");
        if (!ig.isActive) throw new Error("Akun Instagram dinonaktifkan");
        if (!ig.facebookAccount.isActive) throw new Error("Akun Facebook terkait dinonaktifkan");
        if (!ig.facebookPage.isEnabled) throw new Error("Facebook Page terkait dinonaktifkan");
        const pageToken = decryptToken(ig.facebookPage.accessTokenEnc);
        const result = await publishToInstagram({
          igUserId: ig.igUserId,
          pageToken,
          mediaType: post.mediaType,
          caption: post.caption,
          mediaUrls: post.mediaUrls,
          onContainer: async (containerId) => {
            await prisma.socialPostTarget.update({ where: { id: target.id }, data: { containerId } });
          },
        });
        remotePostId = result.mediaId;
        accountLabel = `@${ig.username}`;
      } else {
        const th = target.threadsAccount;
        if (!th) throw new Error("Target akun Threads tidak ditemukan");
        if (!th.isActive) throw new Error("Akun Threads dinonaktifkan");
        const accessToken = decryptToken(th.accessTokenEnc);
        const result = await publishToThreads({
          threadsUserId: th.threadsUserId,
          accessToken,
          mediaType: post.mediaType,
          caption: post.caption,
          mediaUrls: post.mediaUrls,
          onContainer: async (containerId) => {
            await prisma.socialPostTarget.update({ where: { id: target.id }, data: { containerId } });
          },
        });
        remotePostId = result.postId;
        accountLabel = `@${th.username}`;
      }

      await prisma.socialPostTarget.update({
        where: { id: target.id },
        data: { status: "SUCCESS", remotePostId, publishedAt: new Date(), lastError: null },
      });
      await audit({
        userId: post.userId,
        facebookAccountId: target.instagramAccount?.facebookAccountId ?? null,
        action: post.platform === "INSTAGRAM" ? "instagram.post_published" : "threads.post_published",
        entity: "SocialPost",
        entityId: post.id,
        metadata: { platform: post.platform, account: accountLabel, remotePostId },
      });
    } catch (err) {
      failures += 1;
      const message = err instanceof Error ? err.message : "Kesalahan tidak dikenal";
      await prisma.socialPostTarget.update({
        where: { id: target.id },
        data: { status: "FAILED", lastError: message.slice(0, 1000) },
      });
      await audit({
        userId: post.userId,
        facebookAccountId: target.instagramAccount?.facebookAccountId ?? null,
        action: post.platform === "INSTAGRAM" ? "instagram.post_failed" : "threads.post_failed",
        entity: "SocialPost",
        entityId: post.id,
        metadata: { platform: post.platform, error: message.slice(0, 500) },
      });
    }
  }

  const targets = await prisma.socialPostTarget.findMany({ where: { socialPostId } });
  const successCount = targets.filter((t) => t.status === "SUCCESS").length;
  const failedCount = targets.filter((t) => t.status === "FAILED").length;

  if (failedCount > 0 && !isFinalAttempt) {
    await prisma.socialPost.update({ where: { id: socialPostId }, data: { status: "QUEUED" } });
    throw new Error(`${failedCount} target ${post.platform} gagal, akan dicoba lagi`);
  }

  const finalStatus =
    successCount === targets.length ? "PUBLISHED" : successCount > 0 ? "PARTIAL" : "FAILED";
  await prisma.socialPost.update({ where: { id: socialPostId }, data: { status: finalStatus } });

  if (post.recurrence !== "NONE" && successCount > 0) {
    await scheduleNextSocialOccurrence(post.id);
  }

  return { successCount, failedCount, status: finalStatus };
}

function nextRunDate(post: {
  recurrence: string;
  recurrenceIntervalHours: number | null;
  scheduledAt: Date | null;
}): Date | null {
  const base = post.scheduledAt && post.scheduledAt > new Date() ? post.scheduledAt : new Date();
  if (post.recurrence === "DAILY") return new Date(base.getTime() + 24 * 60 * 60 * 1000);
  if (post.recurrence === "WEEKLY") return new Date(base.getTime() + 7 * 24 * 60 * 60 * 1000);
  if (post.recurrence === "INTERVAL_HOURS") {
    const hours =
      post.recurrenceIntervalHours && post.recurrenceIntervalHours > 0
        ? post.recurrenceIntervalHours
        : 24;
    return new Date(base.getTime() + hours * 60 * 60 * 1000);
  }
  return null;
}

async function scheduleNextSocialOccurrence(socialPostId: string) {
  const { enqueueSocialPost } = await import("./queue");
  const post = await prisma.socialPost.findUnique({
    where: { id: socialPostId },
    include: { targets: true },
  });
  if (!post) return;
  const next = nextRunDate(post);
  if (!next) return;
  if (post.recurrenceEndsAt && next > post.recurrenceEndsAt) return;
  const clone = await prisma.socialPost.create({
    data: {
      userId: post.userId,
      platform: post.platform,
      mediaType: post.mediaType,
      caption: post.caption,
      mediaUrls: post.mediaUrls,
      status: "SCHEDULED",
      scheduledAt: next,
      recurrence: post.recurrence,
      recurrenceIntervalHours: post.recurrenceIntervalHours,
      recurrenceEndsAt: post.recurrenceEndsAt,
      targets: {
        create: post.targets.map((t) => ({
          instagramAccountId: t.instagramAccountId,
          threadsAccountId: t.threadsAccountId,
        })),
      },
    },
  });
  await enqueueSocialPost(clone.id, next);
}
