import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "./auth";
import { prisma } from "./db";
import { enqueueSocialPost } from "./queue";
import { rateLimit, verifyCsrf } from "./security";
import { audit } from "./audit";

/** Handler bersama API posting Instagram & Threads (isolasi per userId). */

export type SocialPlatformName = "INSTAGRAM" | "THREADS";

const createSchema = z.object({
  caption: z.string().max(10000).default(""),
  mediaType: z.enum(["TEXT", "IMAGE", "VIDEO", "CAROUSEL"]).default("TEXT"),
  mediaUrls: z.array(z.url()).max(10).default([]),
  accountIds: z.array(z.string().min(1)).min(1).max(50),
  mode: z.enum(["draft", "schedule", "publish"]).default("draft"),
  scheduledAt: z.iso.datetime().optional().nullable(),
  recurrence: z.enum(["NONE", "DAILY", "WEEKLY", "INTERVAL_HOURS"]).default("NONE"),
  recurrenceIntervalHours: z.number().int().min(1).max(24 * 30).optional().nullable(),
  recurrenceEndsAt: z.iso.datetime().optional().nullable(),
});

export async function listSocialPosts(platform: SocialPlatformName) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const posts = await prisma.socialPost.findMany({
    where: { userId: user.id, platform },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      targets: {
        include: {
          instagramAccount: { select: { id: true, username: true, profilePictureUrl: true } },
          threadsAccount: { select: { id: true, username: true, profilePictureUrl: true } },
        },
      },
    },
  });
  return NextResponse.json({ posts });
}

export async function createSocialPost(req: Request, platform: SocialPlatformName) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const limited = rateLimit(req, `social-posts-${platform.toLowerCase()}`, 60, 60 * 1000);
  if (limited) return limited;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Data posting tidak valid", details: parsed.error.issues.map((i) => i.message) },
      { status: 400 },
    );
  }
  const data = parsed.data;
  const label = platform === "INSTAGRAM" ? "Instagram" : "Threads";

  if (platform === "INSTAGRAM" && data.mediaType === "TEXT") {
    return NextResponse.json(
      { error: "Instagram tidak mendukung posting teks saja; pilih gambar, video/Reels, atau carousel" },
      { status: 400 },
    );
  }
  if (platform === "THREADS" && data.mediaType === "CAROUSEL") {
    return NextResponse.json({ error: "Carousel Threads belum didukung" }, { status: 400 });
  }
  if (data.mediaType === "TEXT" && !data.caption.trim()) {
    return NextResponse.json({ error: "Posting teks tidak boleh kosong" }, { status: 400 });
  }
  if (data.mediaType !== "TEXT" && data.mediaUrls.length === 0) {
    return NextResponse.json(
      { error: `URL media publik wajib diisi untuk posting ${label} (file lokal tidak bisa diakses server Meta)` },
      { status: 400 },
    );
  }
  if (data.mediaType === "CAROUSEL" && data.mediaUrls.length < 2) {
    return NextResponse.json({ error: "Carousel membutuhkan minimal 2 URL media" }, { status: 400 });
  }
  if (data.mode === "schedule" && !data.scheduledAt) {
    return NextResponse.json({ error: "Waktu jadwal wajib diisi" }, { status: 400 });
  }
  if (data.recurrence === "INTERVAL_HOURS" && !data.recurrenceIntervalHours) {
    return NextResponse.json({ error: "Interval pengulangan (jam) wajib diisi" }, { status: 400 });
  }

  // Isolasi data: akun tujuan harus milik user ini.
  const accountIds = [...new Set(data.accountIds)];
  const accounts =
    platform === "INSTAGRAM"
      ? await prisma.instagramAccount.findMany({
          where: { id: { in: accountIds }, userId: user.id },
          select: { id: true },
        })
      : await prisma.threadsAccount.findMany({
          where: { id: { in: accountIds }, userId: user.id },
          select: { id: true },
        });
  if (accounts.length !== accountIds.length) {
    return NextResponse.json(
      { error: `Sebagian akun ${label} tidak ditemukan atau bukan milik Anda` },
      { status: 400 },
    );
  }

  const scheduledAt =
    data.mode === "schedule" && data.scheduledAt
      ? new Date(data.scheduledAt)
      : data.mode === "publish"
        ? new Date()
        : null;
  const status = data.mode === "draft" ? "DRAFT" : data.mode === "schedule" ? "SCHEDULED" : "QUEUED";

  const post = await prisma.socialPost.create({
    data: {
      userId: user.id,
      platform,
      caption: data.caption,
      mediaType: data.mediaType,
      mediaUrls: data.mediaType === "TEXT" ? [] : data.mediaUrls,
      status,
      scheduledAt,
      recurrence: data.recurrence,
      recurrenceIntervalHours: data.recurrenceIntervalHours ?? null,
      recurrenceEndsAt: data.recurrenceEndsAt ? new Date(data.recurrenceEndsAt) : null,
      targets: {
        create: accounts.map((a) =>
          platform === "INSTAGRAM"
            ? { instagramAccountId: a.id }
            : { threadsAccountId: a.id },
        ),
      },
    },
    include: { targets: true },
  });

  if (data.mode !== "draft") {
    try {
      await enqueueSocialPost(post.id, scheduledAt);
      if (data.mode === "schedule") {
        await prisma.socialPostTarget.updateMany({
          where: { socialPostId: post.id },
          data: { status: "QUEUED" },
        });
      }
    } catch {
      return NextResponse.json(
        {
          error: "Posting tersimpan, tetapi antrean (Redis) tidak terjangkau. Pastikan worker & Redis berjalan.",
          post,
        },
        { status: 503 },
      );
    }
  }

  await audit({
    userId: user.id,
    action: `${platform.toLowerCase()}.post_${data.mode === "draft" ? "draft_created" : data.mode === "schedule" ? "scheduled" : "queued"}`,
    entity: "SocialPost",
    entityId: post.id,
    metadata: {
      platform,
      accountCount: accounts.length,
      mediaType: data.mediaType,
      scheduledAt: scheduledAt?.toISOString() ?? null,
    },
  });

  return NextResponse.json({ post }, { status: 201 });
}
