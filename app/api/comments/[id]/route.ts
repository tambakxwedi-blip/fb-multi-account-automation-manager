import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { enqueueCommentReply } from "@/lib/queue";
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

  const log = await prisma.commentLog.findFirst({
    where: { id, userId: user.id },
    include: { page: true, rule: true },
  });
  if (!log) return NextResponse.json({ error: "Log komentar tidak ditemukan" }, { status: 404 });
  if (log.status === "SENT") {
    return NextResponse.json({ error: "Komentar ini sudah dibalas" }, { status: 409 });
  }

  if (parsed.data.action === "reject") {
    await prisma.commentLog.update({ where: { id }, data: { status: "REJECTED" } });
    await audit({
      userId: user.id,
      facebookAccountId: log.page.facebookAccountId,
      action: "comment.reply_rejected",
      entity: "CommentLog",
      entityId: id,
    });
    return NextResponse.json({ ok: true });
  }

  // approve / retry: opsional edit teks, lalu antrekan dengan jeda aturan.
  const delaySec = log.rule
    ? log.rule.delayMinSec + Math.random() * Math.max(0, log.rule.delayMaxSec - log.rule.delayMinSec)
    : 5;
  await prisma.commentLog.update({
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
    await enqueueCommentReply(id, delaySec * 1000);
  } catch {
    return NextResponse.json(
      { error: "Balasan tersimpan, tetapi antrean (Redis) tidak terjangkau. Pastikan worker & Redis berjalan." },
      { status: 503 },
    );
  }
  await audit({
    userId: user.id,
    facebookAccountId: log.page.facebookAccountId,
    action: parsed.data.action === "retry" ? "comment.reply_retry" : "comment.reply_approved",
    entity: "CommentLog",
    entityId: id,
  });
  return NextResponse.json({ ok: true, delaySec: Math.round(delaySec) });
}
