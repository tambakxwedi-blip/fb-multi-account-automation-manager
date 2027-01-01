import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { enqueuePost } from "@/lib/queue";
import { verifyCsrf } from "@/lib/security";
import { audit } from "@/lib/audit";

const actionSchema = z.object({ action: z.enum(["publish", "cancel", "retry"]) });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const { id } = await params;
  const post = await prisma.post.findFirst({
    where: { id, userId: user.id },
    include: {
      targets: {
        include: {
          page: {
            select: {
              id: true, name: true, pageId: true, pictureUrl: true,
              facebookAccount: { select: { name: true } },
            },
          },
        },
      },
    },
  });
  if (!post) return NextResponse.json({ error: "Posting tidak ditemukan" }, { status: 404 });
  return NextResponse.json({ post });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const { id } = await params;
  const parsed = actionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Aksi tidak valid" }, { status: 400 });

  const post = await prisma.post.findFirst({ where: { id, userId: user.id } });
  if (!post) return NextResponse.json({ error: "Posting tidak ditemukan" }, { status: 404 });

  if (parsed.data.action === "cancel") {
    if (["PUBLISHED", "PUBLISHING"].includes(post.status)) {
      return NextResponse.json({ error: "Posting yang sudah terbit/sedang diterbitkan tidak bisa dibatalkan" }, { status: 409 });
    }
    await prisma.post.update({ where: { id }, data: { status: "CANCELLED" } });
    await audit({ userId: user.id, action: "post.cancelled", entity: "Post", entityId: id });
    return NextResponse.json({ ok: true });
  }

  // publish / retry: target gagal direset, target sukses tidak diulang.
  await prisma.postTarget.updateMany({
    where: { postId: id, status: { in: ["FAILED", "PENDING"] } },
    data: { status: "QUEUED", lastError: null },
  });
  await prisma.post.update({ where: { id }, data: { status: "QUEUED", scheduledAt: new Date() } });
  try {
    await enqueuePost(id, new Date());
  } catch {
    return NextResponse.json({ error: "Antrean (Redis) tidak terjangkau. Pastikan worker & Redis berjalan." }, { status: 503 });
  }
  await audit({ userId: user.id, action: `post.${parsed.data.action}`, entity: "Post", entityId: id });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const { id } = await params;
  const post = await prisma.post.findFirst({ where: { id, userId: user.id } });
  if (!post) return NextResponse.json({ error: "Posting tidak ditemukan" }, { status: 404 });
  await prisma.post.delete({ where: { id } });
  await audit({ userId: user.id, action: "post.deleted", entity: "Post", entityId: id });
  return NextResponse.json({ ok: true });
}
