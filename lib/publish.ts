import { readFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "./db";
import { decryptToken } from "./crypto";
import { graphPostForm } from "./meta";
import { audit } from "./audit";

function uploadDir() {
  return path.resolve(process.cwd(), process.env.UPLOAD_DIR || "./uploads");
}

async function localFileBlob(mediaPath: string) {
  const full = path.join(uploadDir(), path.basename(mediaPath));
  const buf = await readFile(full);
  return { blob: new Blob([new Uint8Array(buf)]), filename: path.basename(mediaPath) };
}

/**
 * Publikasikan satu posting ke semua target Page yang belum sukses.
 * Mengembalikan ringkasan; melempar error bila masih ada target gagal
 * (agar BullMQ melakukan retry untuk target yang gagal saja).
 */
export async function publishPost(postId: string, isFinalAttempt: boolean) {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    include: {
      targets: {
        include: { page: { include: { facebookAccount: true } } },
      },
    },
  });
  if (!post) return { skipped: true };
  if (post.status === "CANCELLED" || post.status === "PUBLISHED") return { skipped: true };

  await prisma.post.update({ where: { id: postId }, data: { status: "PUBLISHING" } });

  let failures = 0;
  for (const target of post.targets) {
    if (target.status === "SUCCESS") continue;
    const page = target.page;
    try {
      if (!page.isEnabled) throw new Error("Page dinonaktifkan");
      if (!page.facebookAccount.isActive) throw new Error("Akun Facebook dinonaktifkan");
      const pageToken = decryptToken(page.accessTokenEnc);

      await prisma.postTarget.update({
        where: { id: target.id },
        data: { status: "PUBLISHING", attempts: { increment: 1 } },
      });

      let fbPostId: string | undefined;
      if (post.mediaType === "IMAGE") {
        const fields: Record<string, string> = { caption: post.message };
        let file;
        if (post.mediaPath) {
          const local = await localFileBlob(post.mediaPath);
          file = { field: "source", ...local };
        } else if (post.mediaUrl) {
          fields.url = post.mediaUrl;
        } else {
          throw new Error("Media gambar tidak ditemukan");
        }
        const result = await graphPostForm<{ id: string; post_id?: string }>(
          `/${page.pageId}/photos`,
          pageToken,
          fields,
          file,
        );
        fbPostId = result.post_id || result.id;
      } else if (post.mediaType === "VIDEO") {
        const fields: Record<string, string> = { description: post.message };
        let file;
        if (post.mediaPath) {
          const local = await localFileBlob(post.mediaPath);
          file = { field: "source", ...local };
        } else if (post.mediaUrl) {
          fields.file_url = post.mediaUrl;
        } else {
          throw new Error("Media video tidak ditemukan");
        }
        const result = await graphPostForm<{ id: string }>(`/${page.pageId}/videos`, pageToken, fields, file);
        fbPostId = result.id;
      } else {
        const result = await graphPostForm<{ id: string }>(`/${page.pageId}/feed`, pageToken, {
          message: post.message,
        });
        fbPostId = result.id;
      }

      await prisma.postTarget.update({
        where: { id: target.id },
        data: { status: "SUCCESS", fbPostId, publishedAt: new Date(), lastError: null },
      });
      await audit({
        userId: post.userId,
        facebookAccountId: page.facebookAccountId,
        action: "post.published",
        entity: "Post",
        entityId: post.id,
        metadata: { pageId: page.pageId, pageName: page.name, fbPostId },
      });
    } catch (err) {
      failures += 1;
      const message = err instanceof Error ? err.message : "Kesalahan tidak dikenal";
      await prisma.postTarget.update({
        where: { id: target.id },
        data: { status: "FAILED", lastError: message.slice(0, 1000) },
      });
      await audit({
        userId: post.userId,
        facebookAccountId: page.facebookAccountId,
        action: "post.failed",
        entity: "Post",
        entityId: post.id,
        metadata: { pageId: page.pageId, pageName: page.name, error: message.slice(0, 500) },
      });
    }
  }

  const targets = await prisma.postTarget.findMany({ where: { postId } });
  const successCount = targets.filter((t) => t.status === "SUCCESS").length;
  const failedCount = targets.filter((t) => t.status === "FAILED").length;

  if (failedCount > 0 && !isFinalAttempt) {
    // Biarkan BullMQ retry; target sukses tidak akan diulang.
    await prisma.post.update({ where: { id: postId }, data: { status: "QUEUED" } });
    throw new Error(`${failedCount} target Page gagal, akan dicoba lagi`);
  }

  const finalStatus =
    successCount === targets.length ? "PUBLISHED" : successCount > 0 ? "PARTIAL" : "FAILED";
  await prisma.post.update({ where: { id: postId }, data: { status: finalStatus } });

  // Pengulangan jadwal: buat kemunculan berikutnya sebagai posting baru.
  if (post.recurrence !== "NONE" && successCount > 0) {
    await scheduleNextOccurrence(post.id);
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
    const hours = post.recurrenceIntervalHours && post.recurrenceIntervalHours > 0 ? post.recurrenceIntervalHours : 24;
    return new Date(base.getTime() + hours * 60 * 60 * 1000);
  }
  return null;
}

async function scheduleNextOccurrence(postId: string) {
  const { enqueuePost } = await import("./queue");
  const post = await prisma.post.findUnique({ where: { id: postId }, include: { targets: true } });
  if (!post) return;
  const next = nextRunDate(post);
  if (!next) return;
  if (post.recurrenceEndsAt && next > post.recurrenceEndsAt) return;
  const clone = await prisma.post.create({
    data: {
      userId: post.userId,
      message: post.message,
      mediaType: post.mediaType,
      mediaUrl: post.mediaUrl,
      mediaPath: post.mediaPath,
      status: "SCHEDULED",
      scheduledAt: next,
      recurrence: post.recurrence,
      recurrenceIntervalHours: post.recurrenceIntervalHours,
      recurrenceEndsAt: post.recurrenceEndsAt,
      targets: { create: post.targets.map((t) => ({ pageId: t.pageId })) },
    },
  });
  await enqueuePost(clone.id, next);
}
