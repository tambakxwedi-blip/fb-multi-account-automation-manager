import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rateLimit, verifyCsrf } from "@/lib/security";
import { audit } from "@/lib/audit";

const ruleSchema = z.object({
  pageId: z.string().min(1),
  enabled: z.boolean().default(false),
  keywords: z.array(z.string().trim().min(1).max(100)).max(50).default([]),
  tone: z.string().trim().min(1).max(100).default("ramah"),
  language: z.string().trim().min(2).max(10).default("id"),
  maxPerHour: z.number().int().min(1).max(500).default(20),
  maxPerDay: z.number().int().min(1).max(5000).default(100),
  bannedWords: z.array(z.string().trim().min(1).max(100)).max(100).default([]),
  approvalMode: z.enum(["AUTO", "MANUAL"]).default("MANUAL"),
  delayMinSec: z.number().int().min(0).max(3600).default(30),
  delayMaxSec: z.number().int().min(0).max(86400).default(180),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const rules = await prisma.commentRule.findMany({
    where: { userId: user.id },
    include: { page: { select: { id: true, name: true, pageId: true } } },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({ rules });
}

/** Buat/perbarui aturan auto-komentar untuk satu Page (upsert per Page). */
export async function POST(req: Request) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const limited = rateLimit(req, "comment-rules", 60, 60 * 1000);
  if (limited) return limited;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });

  const parsed = ruleSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Aturan tidak valid" }, { status: 400 });
  const data = parsed.data;
  if (data.delayMaxSec < data.delayMinSec) {
    return NextResponse.json({ error: "Jeda maksimum tidak boleh lebih kecil dari jeda minimum" }, { status: 400 });
  }

  const page = await prisma.facebookPage.findFirst({ where: { id: data.pageId, userId: user.id } });
  if (!page) return NextResponse.json({ error: "Page tidak ditemukan" }, { status: 404 });

  const rule = await prisma.commentRule.upsert({
    where: { pageId: data.pageId },
    create: { userId: user.id, ...data },
    update: { ...data },
  });
  await audit({
    userId: user.id,
    facebookAccountId: page.facebookAccountId,
    action: data.enabled ? "comment.rule_enabled" : "comment.rule_updated",
    entity: "CommentRule",
    entityId: rule.id,
    metadata: { pageName: page.name, approvalMode: data.approvalMode },
  });
  return NextResponse.json({ rule });
}
