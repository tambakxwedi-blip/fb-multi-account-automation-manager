import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/components/format";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [accounts, activeAccounts, pages, posts, successTargets, failedTargets, nextScheduled, recentActivity, pendingComments, sentComments, igAccounts, thAccounts, igSuccess, igFailed, thSuccess, thFailed, socialPending] =
    await Promise.all([
      prisma.facebookAccount.count({ where: { userId: user.id } }),
      prisma.facebookAccount.count({ where: { userId: user.id, isActive: true } }),
      prisma.facebookPage.count({ where: { userId: user.id } }),
      prisma.post.count({ where: { userId: user.id } }),
      prisma.postTarget.count({ where: { status: "SUCCESS", post: { userId: user.id } } }),
      prisma.postTarget.count({ where: { status: "FAILED", post: { userId: user.id } } }),
      prisma.post.findFirst({
        where: { userId: user.id, status: { in: ["SCHEDULED", "QUEUED"] }, scheduledAt: { gte: new Date() } },
        orderBy: { scheduledAt: "asc" },
        include: { targets: { include: { page: { select: { name: true } } } } },
      }),
      prisma.auditLog.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 15,
        include: { facebookAccount: { select: { name: true } } },
      }),
      prisma.commentLog.count({ where: { userId: user.id, status: "PENDING_APPROVAL" } }),
      prisma.commentLog.count({ where: { userId: user.id, status: "SENT" } }),
      prisma.instagramAccount.count({ where: { userId: user.id, isActive: true } }),
      prisma.threadsAccount.count({ where: { userId: user.id, isActive: true } }),
      prisma.socialPostTarget.count({
        where: { status: "SUCCESS", socialPost: { userId: user.id, platform: "INSTAGRAM" } },
      }),
      prisma.socialPostTarget.count({
        where: { status: "FAILED", socialPost: { userId: user.id, platform: "INSTAGRAM" } },
      }),
      prisma.socialPostTarget.count({
        where: { status: "SUCCESS", socialPost: { userId: user.id, platform: "THREADS" } },
      }),
      prisma.socialPostTarget.count({
        where: { status: "FAILED", socialPost: { userId: user.id, platform: "THREADS" } },
      }),
      prisma.socialCommentLog.count({ where: { userId: user.id, status: "PENDING_APPROVAL" } }),
    ]);

  const stats = [
    { label: "Akun Facebook terhubung", value: accounts, hint: `${activeAccounts} aktif` },
    { label: "Total Page", value: pages, hint: "dari semua akun" },
    { label: "Total posting", value: posts, hint: "termasuk draf & jadwal" },
    { label: "Publikasi berhasil", value: successTargets, hint: "per target Page" },
    { label: "Publikasi gagal", value: failedTargets, hint: "per target Page" },
    { label: "Balasan komentar AI", value: sentComments, hint: `${pendingComments} menunggu persetujuan` },
    {
      label: "Instagram",
      value: igAccounts,
      hint: `akun aktif · ${igSuccess} posting berhasil · ${igFailed} gagal`,
    },
    {
      label: "Threads",
      value: thAccounts,
      hint: `akun aktif · ${thSuccess} posting berhasil · ${thFailed} gagal`,
    },
    {
      label: "Balasan AI IG/Threads",
      value: socialPending,
      hint: "menunggu persetujuan",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-sm text-slate-500">Ringkasan akun, Page, dan otomatisasi posting Anda.</p>
        </div>
        <div className="flex gap-2">
          <a href="/api/facebook/connect" className="btn-secondary">+ Connect Facebook</a>
          <Link href="/posts/new" className="btn">Buat Posting</Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        {stats.map((s) => (
          <div key={s.label} className="card">
            <p className="text-sm text-slate-500">{s.label}</p>
            <p className="mt-1 text-3xl font-bold">{s.value}</p>
            <p className="text-xs text-slate-400">{s.hint}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card">
          <h2 className="font-semibold">Jadwal posting berikutnya</h2>
          {nextScheduled ? (
            <div className="mt-3 text-sm">
              <p className="font-medium">{formatDateTime(nextScheduled.scheduledAt)}</p>
              <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-slate-600">
                {nextScheduled.message || "(posting media tanpa teks)"}
              </p>
              <p className="mt-2 text-slate-500">
                Tujuan: {nextScheduled.targets.map((t) => t.page.name).join(", ")}
              </p>
              <Link href={`/posts/${nextScheduled.id}`} className="mt-2 inline-block font-medium text-brand-600">
                Lihat detail →
              </Link>
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-500">Belum ada jadwal posting berikutnya.</p>
          )}
        </div>

        <div className="card">
          <h2 className="font-semibold">Riwayat aktivitas terbaru</h2>
          {recentActivity.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Belum ada aktivitas.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {recentActivity.map((log) => (
                <li key={log.id} className="flex items-start justify-between gap-3">
                  <span>
                    <span className="font-medium">{log.action}</span>
                    {log.facebookAccount && <span className="text-slate-500"> · {log.facebookAccount.name}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-slate-400">{formatDateTime(log.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/activity" className="mt-3 inline-block text-sm font-medium text-brand-600">
            Semua aktivitas →
          </Link>
        </div>
      </div>
    </div>
  );
}
