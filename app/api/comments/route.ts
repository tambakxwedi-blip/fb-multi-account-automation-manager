import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { pollAllCommentRules } from "@/lib/comments";
import { rateLimit, verifyCsrf } from "@/lib/security";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const status = new URL(req.url).searchParams.get("status");
  const logs = await prisma.commentLog.findMany({
    where: { userId: user.id, ...(status ? { status: status as never } : {}) },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { page: { select: { id: true, name: true, pageId: true } } },
  });
  return NextResponse.json({ logs });
}

/** Periksa komentar baru sekarang untuk semua aturan aktif milik user. */
export async function POST(req: Request) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const limited = rateLimit(req, "comment-poll", 10, 60 * 1000);
  if (limited) return limited;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });

  const rules = await prisma.commentRule.findMany({
    where: { userId: user.id, enabled: true },
    select: { id: true },
  });
  if (rules.length === 0) {
    return NextResponse.json({ error: "Belum ada aturan auto-komentar yang aktif" }, { status: 400 });
  }
  const { pollCommentsForRule } = await import("@/lib/comments");
  const results = [];
  for (const rule of rules) {
    try {
      results.push(await pollCommentsForRule(rule.id));
    } catch (err) {
      results.push({ error: err instanceof Error ? err.message : "Polling gagal" });
    }
  }
  void pollAllCommentRules; // (worker memakai fungsi ini berkala)
  return NextResponse.json({ ok: true, results });
}
