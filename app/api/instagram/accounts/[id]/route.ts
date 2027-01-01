import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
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

  const account = await prisma.instagramAccount.findFirst({ where: { id, userId: user.id } });
  if (!account) return NextResponse.json({ error: "Akun Instagram tidak ditemukan" }, { status: 404 });

  const updated = await prisma.instagramAccount.update({
    where: { id },
    data: { isActive: parsed.data.isActive },
    select: { id: true, isActive: true },
  });
  await audit({
    userId: user.id,
    facebookAccountId: account.facebookAccountId,
    action: parsed.data.isActive ? "instagram.activated" : "instagram.deactivated",
    entity: "InstagramAccount",
    entityId: id,
    metadata: { username: account.username },
  });
  return NextResponse.json({ account: updated });
}

/**
 * Hapus akun Instagram dari aplikasi (data lokal saja). Akun IG tidak punya
 * token tersendiri; untuk mencabut izin sepenuhnya, putuskan akun Facebook
 * terkait atau cabut izin aplikasi di pengaturan Facebook/Instagram.
 */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const { id } = await params;

  const account = await prisma.instagramAccount.findFirst({ where: { id, userId: user.id } });
  if (!account) return NextResponse.json({ error: "Akun Instagram tidak ditemukan" }, { status: 404 });

  await audit({
    userId: user.id,
    action: "instagram.removed",
    entity: "InstagramAccount",
    entityId: id,
    metadata: { username: account.username },
  });
  await prisma.instagramAccount.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
