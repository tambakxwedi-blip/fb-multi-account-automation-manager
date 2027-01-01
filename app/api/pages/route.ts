import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const accountId = new URL(req.url).searchParams.get("accountId");
  const pages = await prisma.facebookPage.findMany({
    where: { userId: user.id, ...(accountId ? { facebookAccountId: accountId } : {}) },
    orderBy: [{ facebookAccount: { name: "asc" } }, { name: "asc" }],
    select: {
      id: true,
      pageId: true,
      name: true,
      category: true,
      pictureUrl: true,
      permissions: true,
      isEnabled: true,
      facebookAccountId: true,
      facebookAccount: { select: { name: true, isActive: true } },
    },
  });
  return NextResponse.json({ pages });
}
