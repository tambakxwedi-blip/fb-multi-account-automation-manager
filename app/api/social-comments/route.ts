import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { pollSocialCommentsForRule } from "@/lib/social-comments";
import { rateLimit, verifyCsrf } from "@/lib/security";

const platformSchema = z.enum(["INSTAGRAM", "THREADS"]);

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const url = new URL(req.url);
  const platform = platformSchema.safeParse(url.searchParams.get("platform"));
  const status = url.searchParams.get("status");
  const logs = await prisma.socialCommentLog.findMany({
    where: {
      userId: user.id,
      ...(platform.success ? { platform: platform.data } : {}),
      ...(status ? { status: status as never } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      instagramAccount: { select: { id: true, username: true } },
      threadsAccount: { select: { id: true, username: true } },
    },
  });
  return NextResponse.json({ logs });
}

/** Periksa komentar/balasan baru sekarang untuk aturan aktif satu platform. */
export async function POST(req: Request) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const limited = rateLimit(req, "social-comment-poll", 10, 60 * 1000);
  if (limited) return limited;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { platform?: string };
  const platform = platformSchema.safeParse(body.platform);
  if (!platform.success) return NextResponse.json({ error: "Platform tidak valid" }, { status: 400 });

  const rules = await prisma.socialCommentRule.findMany({
    where: { userId: user.id, platform: platform.data, enabled: true },
    select: { id: true },
  });
  if (rules.length === 0) {
    return NextResponse.json(
      { error: "Belum ada aturan auto-balasan yang aktif untuk platform ini" },
      { status: 400 },
    );
  }
  const results = [];
  for (const rule of rules) {
    try {
      results.push(await pollSocialCommentsForRule(rule.id));
    } catch (err) {
      results.push({ error: err instanceof Error ? err.message : "Polling gagal" });
    }
  }
  return NextResponse.json({ ok: true, results });
}
