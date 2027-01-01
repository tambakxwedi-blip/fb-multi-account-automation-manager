import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { verifyCsrf } from "@/lib/security";
import { audit } from "@/lib/audit";

const schema = z.object({ isEnabled: z.boolean() });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });

  const page = await prisma.facebookPage.findFirst({ where: { id, userId: user.id } });
  if (!page) return NextResponse.json({ error: "Page tidak ditemukan" }, { status: 404 });

  const updated = await prisma.facebookPage.update({
    where: { id },
    data: { isEnabled: parsed.data.isEnabled },
    select: { id: true, isEnabled: true },
  });
  await audit({
    userId: user.id,
    facebookAccountId: page.facebookAccountId,
    action: parsed.data.isEnabled ? "page.enabled" : "page.disabled",
    entity: "FacebookPage",
    entityId: id,
    metadata: { pageName: page.name },
  });
  return NextResponse.json({ page: updated });
}
