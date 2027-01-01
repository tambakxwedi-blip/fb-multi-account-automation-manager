import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { CommentRuleForm } from "@/components/CommentRuleForm";
import { CommentLogActions, PollCommentsButton } from "@/components/CommentLogActions";
import { formatDateTime, statusBadgeClass } from "@/components/format";

export const dynamic = "force-dynamic";

const COMMENT_STATUS_LABEL: Record<string, string> = {
  PENDING_APPROVAL: "Menunggu persetujuan",
  QUEUED: "Dalam antrean",
  SENT: "Terkirim",
  FAILED: "Gagal",
  SKIPPED: "Dilewati",
  REJECTED: "Ditolak",
};

export default async function CommentsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [pages, logs, pendingCount, sentCount, failedCount] = await Promise.all([
    prisma.facebookPage.findMany({
      where: { userId: user.id },
      orderBy: [{ facebookAccount: { name: "asc" } }, { name: "asc" }],
      include: {
        facebookAccount: { select: { name: true } },
        commentRule: true,
      },
    }),
    prisma.commentLog.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { page: { select: { name: true } } },
    }),
    prisma.commentLog.count({ where: { userId: user.id, status: "PENDING_APPROVAL" } }),
    prisma.commentLog.count({ where: { userId: user.id, status: "SENT" } }),
    prisma.commentLog.count({ where: { userId: user.id, status: "FAILED" } }),
  ]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Auto Komentar AI</h1>
          <p className="max-w-2xl text-sm text-slate-500">
            AI menyusun balasan untuk komentar pada posting Page Anda lewat Graph API resmi, memakai provider
            di <Link href="/ai-settings" className="font-medium text-brand-600">Pengaturan AI</Link>.
            Komentar Page sendiri tidak dibalas, komentar yang sama tidak dibalas dua kali, dan batas
            per jam/hari + jeda acak menjaga agar tidak spam. Membalas komentar membutuhkan izin{" "}
            <code>pages_manage_engagement</code> yang disetujui App Review Meta.
          </p>
          <p className="mt-2 text-sm text-slate-600">
            Menunggu persetujuan: <strong>{pendingCount}</strong> · Terkirim: <strong>{sentCount}</strong> ·
            Gagal: <strong>{failedCount}</strong>
          </p>
        </div>
        <PollCommentsButton />
      </div>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Aturan per Page</h2>
        {pages.length === 0 ? (
          <div className="card text-center text-sm text-slate-500">
            Belum ada Page. <Link href="/accounts" className="font-medium text-brand-600">Hubungkan akun Facebook</Link> terlebih dahulu.
          </div>
        ) : (
          pages.map((page) => (
            <CommentRuleForm
              key={page.id}
              page={{
                id: page.id,
                name: page.name,
                accountName: page.facebookAccount.name,
                rule: page.commentRule
                  ? {
                      enabled: page.commentRule.enabled,
                      keywords: page.commentRule.keywords,
                      tone: page.commentRule.tone,
                      language: page.commentRule.language,
                      maxPerHour: page.commentRule.maxPerHour,
                      maxPerDay: page.commentRule.maxPerDay,
                      bannedWords: page.commentRule.bannedWords,
                      approvalMode: page.commentRule.approvalMode,
                      delayMinSec: page.commentRule.delayMinSec,
                      delayMaxSec: page.commentRule.delayMaxSec,
                    }
                  : null,
              }}
            />
          ))
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Riwayat komentar & balasan</h2>
        {logs.length === 0 ? (
          <div className="card text-center text-sm text-slate-500">
            Belum ada komentar tercatat. Aktifkan aturan di atas, lalu worker memeriksa komentar baru tiap menit.
          </div>
        ) : (
          logs.map((log) => (
            <div key={log.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-500">
                    {log.page.name} · {log.authorName || "Pengunjung"} · {formatDateTime(log.createdAt)}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap font-medium">💬 {log.message}</p>
                  {log.replyText && (
                    <p className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm ring-1 ring-slate-200">
                      🤖 {log.replyText}
                    </p>
                  )}
                  {log.skipReason && <p className="mt-1 text-xs text-amber-700">{log.skipReason}</p>}
                  {log.lastError && <p className="mt-1 text-xs text-red-600">Error: {log.lastError}</p>}
                  {log.repliedAt && (
                    <p className="mt-1 text-xs text-slate-400">Terkirim {formatDateTime(log.repliedAt)}</p>
                  )}
                </div>
                <span className={`badge shrink-0 ${statusBadgeClass(log.status === "SENT" ? "SUCCESS" : log.status)}`}>
                  {COMMENT_STATUS_LABEL[log.status] ?? log.status}
                </span>
              </div>
              <CommentLogActions logId={log.id} status={log.status} initialReply={log.replyText ?? ""} />
            </div>
          ))
        )}
      </section>
    </div>
  );
}
