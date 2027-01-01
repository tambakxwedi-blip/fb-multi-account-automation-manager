import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { enqueueSocialCommentReply } from "@/lib/queue";
import { verifyCsrf } from "@/lib/security";
import { audit } from "@/lib/audit";

const schema = z.object({
  action: z.enum(["approve", "reject", "retry"]),
  replyText: z.string().trim().min(1).max(2000).optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Aksi tidak valid" }, { status: 400 });

  const log = await prisma.socialCommentLog.findFirst({
    where: { id, userId: user.id },
    include: { rule: true, instagramAccount: { select: { facebookAccountId: true } } },
  });
  if (!log) return NextResponse.json({ error: "Log komentar tidak ditemukan" }, { status: 404 });
  if (log.status === "SENT") {
    return NextResponse.json({ error: "Komentar ini sudah dibalas" }, { status: 409 });
  }
  const platformLabel = log.platform.toLowerCase();
  const facebookAccountId = log.instagramAccount?.facebookAccountId ?? null;

  if (parsed.data.action === "reject") {
    await prisma.socialCommentLog.update({ where: { id }, data: { status: "REJECTED" } });
    await audit({
      userId: user.id,
      facebookAccountId,
      action: `${platformLabel}.reply_rejected`,
      entity: "SocialCommentLog",
      entityId: id,
    });
    return NextResponse.json({ ok: true });
  }

  const delaySec = log.rule
    ? log.rule.delayMinSec + Math.random() * Math.max(0, log.rule.delayMaxSec - log.rule.delayMinSec)
    : 5;
  await prisma.socialCommentLog.update({
    where: { id },
    data: {
      status: "QUEUED",
      ...(parsed.data.replyText ? { replyText: parsed.data.replyText } : {}),
      scheduledFor: new Date(Date.now() + delaySec * 1000),
      lastError: null,
      skipReason: null,
    },
  });
  try {
    await enqueueSocialCommentReply(id, delaySec * 1000);
  } catch {
    return NextResponse.json(
      { error: "Balasan tersimpan, tetapi antrean (Redis) tidak terjangkau. Pastikan worker & Redis berjalan." },
      { status: 503 },
    );
  }
  await audit({
    userId: user.id,
    facebookAccountId,
    action: `${platformLabel}.${parsed.data.action === "retry" ? "reply_retry" : "reply_approved"}`,
    entity: "SocialCommentLog",
    entityId: id,
  });
  return NextResponse.json({ ok: true, delaySec: Math.round(delaySec) });
}
