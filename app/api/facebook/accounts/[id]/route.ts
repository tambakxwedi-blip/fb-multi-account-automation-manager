import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { decryptToken } from "@/lib/crypto";
import { graphDelete } from "@/lib/meta";
import { verifyCsrf } from "@/lib/security";
import { audit } from "@/lib/audit";

const patchSchema = z.object({ isActive: z.boolean() });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const { id } = await params;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });

  const account = await prisma.facebookAccount.findFirst({ where: { id, userId: user.id } });
  if (!account) return NextResponse.json({ error: "Akun tidak ditemukan" }, { status: 404 });

  const updated = await prisma.facebookAccount.update({
    where: { id },
    data: { isActive: parsed.data.isActive },
    select: { id: true, isActive: true },
  });
  await audit({
    userId: user.id,
    facebookAccountId: id,
    action: parsed.data.isActive ? "facebook.activated" : "facebook.deactivated",
    entity: "FacebookAccount",
    entityId: id,
  });
  return NextResponse.json({ account: updated });
}

/** Hapus koneksi: revoke izin di Facebook (best effort) lalu hapus data lokal. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const { id } = await params;

  const account = await prisma.facebookAccount.findFirst({ where: { id, userId: user.id } });
  if (!account) return NextResponse.json({ error: "Akun tidak ditemukan" }, { status: 404 });

  let revoked = false;
  try {
    await graphDelete("/me/permissions", decryptToken(account.accessTokenEnc));
    revoked = true;
  } catch {
    // Token mungkin sudah kedaluwarsa; penghapusan lokal tetap dilanjutkan.
  }

  await audit({
    userId: user.id,
    action: "facebook.disconnected",
    entity: "FacebookAccount",
    entityId: id,
    metadata: { name: account.name, revoked },
  });
  await prisma.facebookAccount.delete({ where: { id } });
  return NextResponse.json({ ok: true, revoked });
}
