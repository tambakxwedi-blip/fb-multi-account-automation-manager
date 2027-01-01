import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });

  const [accounts, pages, posts, successTargets, failedTargets, nextScheduled, recentActivity, instagramAccounts, threadsAccounts, socialSuccess, socialFailed, socialPendingReplies] =
    await Promise.all([
      prisma.facebookAccount.count({ where: { userId: user.id } }),
      prisma.facebookPage.count({ where: { userId: user.id } }),
      prisma.post.count({ where: { userId: user.id } }),
      prisma.postTarget.count({ where: { status: "SUCCESS", post: { userId: user.id } } }),
      prisma.postTarget.count({ where: { status: "FAILED", post: { userId: user.id } } }),
      prisma.post.findFirst({
        where: { userId: user.id, status: { in: ["SCHEDULED", "QUEUED"] }, scheduledAt: { gte: new Date() } },
        orderBy: { scheduledAt: "asc" },
        select: { id: true, message: true, scheduledAt: true },
      }),
      prisma.auditLog.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 20,
        include: { facebookAccount: { select: { name: true } } },
      }),
      prisma.instagramAccount.count({ where: { userId: user.id, isActive: true } }),
      prisma.threadsAccount.count({ where: { userId: user.id, isActive: true } }),
      prisma.socialPostTarget.count({
        where: { status: "SUCCESS", socialPost: { userId: user.id } },
      }),
      prisma.socialPostTarget.count({
        where: { status: "FAILED", socialPost: { userId: user.id } },
      }),
      prisma.socialCommentLog.count({ where: { userId: user.id, status: "PENDING_APPROVAL" } }),
    ]);

  return NextResponse.json({
    stats: {
      accounts,
      pages,
      posts,
      successTargets,
      failedTargets,
      instagramAccounts,
      threadsAccounts,
      socialSuccess,
      socialFailed,
      socialPendingReplies,
    },
    nextScheduled,
    recentActivity,
  });
}
