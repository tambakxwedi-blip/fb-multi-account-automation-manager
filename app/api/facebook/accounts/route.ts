import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const accounts = await prisma.facebookAccount.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      fbUserId: true,
      name: true,
      email: true,
      pictureUrl: true,
      tokenExpiresAt: true,
      scopes: true,
      isActive: true,
      lastSyncedAt: true,
      createdAt: true,
      _count: { select: { pages: true } },
    },
  });
  return NextResponse.json({ accounts });
}
