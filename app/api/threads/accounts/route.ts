import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const accounts = await prisma.threadsAccount.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      threadsUserId: true,
      username: true,
      name: true,
      profilePictureUrl: true,
      tokenExpiresAt: true,
      scopes: true,
      isActive: true,
      lastSyncedAt: true,
      createdAt: true,
    },
  });
  return NextResponse.json({ accounts });
}
