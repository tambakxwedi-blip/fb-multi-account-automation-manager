import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { syncInstagramAccounts } from "@/lib/instagram";
import { rateLimit, verifyCsrf } from "@/lib/security";
import { audit } from "@/lib/audit";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const accounts = await prisma.instagramAccount.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    include: {
      facebookAccount: { select: { id: true, name: true } },
      facebookPage: { select: { id: true, name: true, pageId: true } },
    },
  });
  return NextResponse.json({ accounts });
}

/** Sinkronkan akun Instagram Professional dari Page yang sudah terhubung. */
export async function POST(req: Request) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const limited = rateLimit(req, "ig-sync", 20, 60 * 1000);
  if (limited) return limited;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });

  const pageCount = await prisma.facebookPage.count({ where: { userId: user.id } });
  if (pageCount === 0) {
    return NextResponse.json(
      { error: "Belum ada Facebook Page terhubung. Hubungkan akun Facebook dulu, lalu sinkronkan Instagram." },
      { status: 400 },
    );
  }

  try {
    const result = await syncInstagramAccounts(user.id);
    await audit({
      userId: user.id,
      action: "instagram.accounts_synced",
      entity: "InstagramAccount",
      metadata: { synced: result.synced, pageCount: result.pageCount },
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal sinkronisasi Instagram";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
