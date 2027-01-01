import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { syncPagesForAccount } from "@/lib/sync-pages";
import { rateLimit, verifyCsrf } from "@/lib/security";
import { audit } from "@/lib/audit";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const limited = rateLimit(req, "fb-sync", 30, 60 * 1000);
  if (limited) return limited;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const { id } = await params;
  try {
    const pageCount = await syncPagesForAccount(id, user.id);
    await audit({
      userId: user.id,
      facebookAccountId: id,
      action: "facebook.pages_synced",
      entity: "FacebookAccount",
      entityId: id,
      metadata: { pageCount },
    });
    return NextResponse.json({ ok: true, pageCount });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal sinkronisasi Page";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
