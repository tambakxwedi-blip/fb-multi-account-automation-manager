import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { enqueuePost } from "@/lib/queue";
import { rateLimit, verifyCsrf } from "@/lib/security";
import { audit } from "@/lib/audit";

const createSchema = z.object({
  message: z.string().max(10000).default(""),
  mediaType: z.enum(["NONE", "IMAGE", "VIDEO"]).default("NONE"),
  mediaUrl: z.url().optional().nullable(),
  mediaPath: z.string().max(255).optional().nullable(),
  pageIds: z.array(z.string().min(1)).min(1).max(50),
  mode: z.enum(["draft", "schedule", "publish"]).default("draft"),
  scheduledAt: z.iso.datetime().optional().nullable(),
  recurrence: z.enum(["NONE", "DAILY", "WEEKLY", "INTERVAL_HOURS"]).default("NONE"),
  recurrenceIntervalHours: z.number().int().min(1).max(24 * 30).optional().nullable(),
  recurrenceEndsAt: z.iso.datetime().optional().nullable(),
});

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const status = new URL(req.url).searchParams.get("status");
  const posts = await prisma.post.findMany({
    where: { userId: user.id, ...(status ? { status: status as never } : {}) },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      targets: {
        include: { page: { select: { id: true, name: true, pageId: true, pictureUrl: true } } },
      },
    },
  });
  return NextResponse.json({ posts });
}

export async function POST(req: Request) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const limited = rateLimit(req, "posts-create", 60, 60 * 1000);
  if (limited) return limited;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Data posting tidak valid", details: parsed.error.issues.map((i) => i.message) }, { status: 400 });
  }
  const data = parsed.data;
  if (data.mediaType === "NONE" && !data.message.trim()) {
    return NextResponse.json({ error: "Posting teks tidak boleh kosong" }, { status: 400 });
  }
  if (data.mediaType !== "NONE" && !data.mediaUrl && !data.mediaPath) {
    return NextResponse.json({ error: "Media wajib diisi untuk posting gambar/video" }, { status: 400 });
  }
  if (data.mode === "schedule" && !data.scheduledAt) {
    return NextResponse.json({ error: "Waktu jadwal wajib diisi" }, { status: 400 });
  }
  if (data.recurrence === "INTERVAL_HOURS" && !data.recurrenceIntervalHours) {
    return NextResponse.json({ error: "Interval pengulangan (jam) wajib diisi" }, { status: 400 });
  }

  // Isolasi data: Page harus milik user ini.
  const pages = await prisma.facebookPage.findMany({
    where: { id: { in: data.pageIds }, userId: user.id },
    select: { id: true },
  });
  if (pages.length !== new Set(data.pageIds).size) {
    return NextResponse.json({ error: "Sebagian Page tidak ditemukan atau bukan milik Anda" }, { status: 400 });
  }

  const scheduledAt =
    data.mode === "schedule" && data.scheduledAt ? new Date(data.scheduledAt) : data.mode === "publish" ? new Date() : null;
  const status = data.mode === "draft" ? "DRAFT" : data.mode === "schedule" ? "SCHEDULED" : "QUEUED";

  const post = await prisma.post.create({
    data: {
      userId: user.id,
      message: data.message,
      mediaType: data.mediaType,
      mediaUrl: data.mediaType === "NONE" ? null : (data.mediaUrl ?? null),
      mediaPath: data.mediaType === "NONE" ? null : (data.mediaPath ?? null),
      status,
      scheduledAt,
      recurrence: data.recurrence,
      recurrenceIntervalHours: data.recurrenceIntervalHours ?? null,
      recurrenceEndsAt: data.recurrenceEndsAt ? new Date(data.recurrenceEndsAt) : null,
      targets: { create: pages.map((p) => ({ pageId: p.id })) },
    },
    include: { targets: true },
  });

  if (data.mode !== "draft") {
    try {
      await enqueuePost(post.id, scheduledAt);
      if (data.mode === "schedule") {
        await prisma.postTarget.updateMany({ where: { postId: post.id }, data: { status: "QUEUED" } });
      }
    } catch {
      return NextResponse.json(
        { error: "Posting tersimpan, tetapi antrean (Redis) tidak terjangkau. Pastikan worker & Redis berjalan.", post },
        { status: 503 },
      );
    }
  }

  await audit({
    userId: user.id,
    action: `post.${data.mode === "draft" ? "draft_created" : data.mode === "schedule" ? "scheduled" : "queued"}`,
    entity: "Post",
    entityId: post.id,
    metadata: { pageCount: pages.length, mediaType: data.mediaType, scheduledAt: scheduledAt?.toISOString() ?? null },
  });

  return NextResponse.json({ post }, { status: 201 });
}
