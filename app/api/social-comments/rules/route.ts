import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rateLimit, verifyCsrf } from "@/lib/security";
import { audit } from "@/lib/audit";

const ruleSchema = z.object({
  platform: z.enum(["INSTAGRAM", "THREADS"]),
  accountId: z.string().min(1),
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

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const platform = new URL(req.url).searchParams.get("platform");
  const rules = await prisma.socialCommentRule.findMany({
    where: {
      userId: user.id,
      ...(platform === "INSTAGRAM" || platform === "THREADS" ? { platform } : {}),
    },
    include: {
      instagramAccount: { select: { id: true, username: true } },
      threadsAccount: { select: { id: true, username: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({ rules });
}

/** Buat/perbarui aturan auto-balasan untuk satu akun IG/Threads (upsert per akun). */
export async function POST(req: Request) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const limited = rateLimit(req, "social-comment-rules", 60, 60 * 1000);
  if (limited) return limited;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });

  const parsed = ruleSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Aturan tidak valid" }, { status: 400 });
  const { platform, accountId, ...fields } = parsed.data;
  if (fields.delayMaxSec < fields.delayMinSec) {
    return NextResponse.json(
      { error: "Jeda maksimum tidak boleh lebih kecil dari jeda minimum" },
      { status: 400 },
    );
  }

  let username: string;
  let facebookAccountId: string | null = null;
  if (platform === "INSTAGRAM") {
    const account = await prisma.instagramAccount.findFirst({
      where: { id: accountId, userId: user.id },
    });
    if (!account) return NextResponse.json({ error: "Akun Instagram tidak ditemukan" }, { status: 404 });
    username = account.username;
    facebookAccountId = account.facebookAccountId;
  } else {
    const account = await prisma.threadsAccount.findFirst({
      where: { id: accountId, userId: user.id },
    });
    if (!account) return NextResponse.json({ error: "Akun Threads tidak ditemukan" }, { status: 404 });
    username = account.username;
  }

  const where =
    platform === "INSTAGRAM"
      ? { instagramAccountId: accountId }
      : { threadsAccountId: accountId };
  const rule = await prisma.socialCommentRule.upsert({
    where,
    create: {
      userId: user.id,
      platform,
      instagramAccountId: platform === "INSTAGRAM" ? accountId : null,
      threadsAccountId: platform === "THREADS" ? accountId : null,
      ...fields,
    },
    update: { ...fields },
  });
  await audit({
    userId: user.id,
    facebookAccountId,
    action: `${platform.toLowerCase()}.${fields.enabled ? "rule_enabled" : "rule_updated"}`,
    entity: "SocialCommentRule",
    entityId: rule.id,
    metadata: { username, approvalMode: fields.approvalMode },
  });
  return NextResponse.json({ rule });
}
