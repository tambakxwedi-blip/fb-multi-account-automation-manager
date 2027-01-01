import Link from "next/link";
import { prisma } from "@/lib/db";
import { threadsConfigured } from "@/lib/threads";
import { SocialAccountActions, SyncInstagramButton } from "./SocialActions";
import { SocialPostComposer } from "./SocialPostComposer";
import {
  PollSocialCommentsButton,
  SocialCommentLogActions,
  SocialCommentRuleForm,
} from "./SocialComment";
import {
  POST_STATUS_LABEL,
  TARGET_STATUS_LABEL,
  formatDateTime,
  statusBadgeClass,
} from "./format";

const COMMENT_STATUS_LABEL: Record<string, string> = {
  PENDING_APPROVAL: "Menunggu persetujuan",
  QUEUED: "Dalam antrean",
  SENT: "Terkirim",
  FAILED: "Gagal",
  SKIPPED: "Dilewati",
  REJECTED: "Ditolak",
};

const MEDIA_LABEL: Record<string, string> = {
  TEXT: "Teks",
  IMAGE: "Gambar",
  VIDEO: "Video",
  CAROUSEL: "Carousel",
};

/** Halaman bersama menu Instagram & Threads. */
export async function SocialPlatformPage({
  platform,
  userId,
  connected,
  error,
}: {
  platform: "INSTAGRAM" | "THREADS";
  userId: string;
  connected?: string;
  error?: string;
}) {
  const isIg = platform === "INSTAGRAM";
  const label = isIg ? "Instagram" : "Threads";

  const [igAccounts, thAccounts, posts, logs, pendingCount, sentCount] = await Promise.all([
    isIg
      ? prisma.instagramAccount.findMany({
          where: { userId },
          orderBy: { createdAt: "asc" },
          include: {
            facebookAccount: { select: { name: true } },
            facebookPage: { select: { name: true } },
            commentRule: true,
          },
        })
      : Promise.resolve([]),
    !isIg
      ? prisma.threadsAccount.findMany({
          where: { userId },
          orderBy: { createdAt: "asc" },
          include: { commentRule: true },
        })
      : Promise.resolve([]),
    prisma.socialPost.findMany({
      where: { userId, platform },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        targets: {
          include: {
            instagramAccount: { select: { username: true } },
            threadsAccount: { select: { username: true } },
          },
        },
      },
    }),
    prisma.socialCommentLog.findMany({
      where: { userId, platform },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        instagramAccount: { select: { username: true } },
        threadsAccount: { select: { username: true } },
      },
    }),
    prisma.socialCommentLog.count({
      where: { userId, platform, status: "PENDING_APPROVAL" },
    }),
    prisma.socialCommentLog.count({ where: { userId, platform, status: "SENT" } }),
  ]);

  const accounts = isIg
    ? igAccounts.map((a) => ({
        id: a.id,
        username: a.username,
        name: a.name,
        profilePictureUrl: a.profilePictureUrl,
        isActive: a.isActive,
        detail: `Page: ${a.facebookPage.name} · Akun Facebook: ${a.facebookAccount.name}`,
        tokenNote: "Memakai Page Access Token terenkripsi",
        lastSyncedAt: a.lastSyncedAt,
        rule: a.commentRule,
      }))
    : thAccounts.map((a) => ({
        id: a.id,
        username: a.username,
        name: a.name,
        profilePictureUrl: a.profilePictureUrl,
        isActive: a.isActive,
        detail: `ID: ${a.threadsUserId}${a.scopes.length ? ` · Izin: ${a.scopes.join(", ")}` : ""}`,
        tokenNote: a.tokenExpiresAt
          ? `Token berlaku sampai ${formatDateTime(a.tokenExpiresAt)}`
          : "Masa berlaku token tidak diketahui",
        lastSyncedAt: a.lastSyncedAt,
        rule: a.commentRule,
      }));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{label}</h1>
          <p className="max-w-2xl text-sm text-slate-500">
            {isIg ? (
              <>
                Akun Instagram Professional (Business/Creator) yang terhubung ke Facebook Page Anda,
                dikelola lewat Meta Graph API resmi. Posting gambar/video/Reels/carousel dan
                auto-komentar AI memakai provider di{" "}
                <Link href="/ai-settings" className="font-medium text-brand-600">
                  Pengaturan AI
                </Link>
                . Media wajib URL publik. Izin <code>instagram_basic</code>,{" "}
                <code>instagram_content_publish</code>, dan <code>instagram_manage_comments</code>{" "}
                membutuhkan App Review Meta; akun yang sudah terhubung sebelumnya perlu reconnect
                Facebook agar menyetujui izin Instagram yang baru.
              </>
            ) : (
              <>
                Akun Threads terhubung terpisah lewat OAuth Threads resmi. Posting teks/gambar/video
                dan auto-balasan AI memakai provider di{" "}
                <Link href="/ai-settings" className="font-medium text-brand-600">
                  Pengaturan AI
                </Link>
                . Media wajib URL publik. Token disimpan terenkripsi AES-256-GCM.
              </>
            )}
          </p>
          <p className="mt-2 text-sm text-slate-600">
            Balasan AI menunggu persetujuan: <strong>{pendingCount}</strong> · Terkirim:{" "}
            <strong>{sentCount}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isIg ? (
            <SyncInstagramButton />
          ) : threadsConfigured() ? (
            <a href="/api/threads/connect" className="btn">
              + Connect Threads
            </a>
          ) : (
            <p className="max-w-xs rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              THREADS_APP_ID / THREADS_APP_SECRET belum diatur di server (.env), jadi Connect
              Threads belum bisa dipakai.
            </p>
          )}
          <PollSocialCommentsButton platform={platform} />
        </div>
      </div>

      {connected && (
        <p className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">
          Akun Threads <strong>@{connected}</strong> berhasil terhubung.
        </p>
      )}
      {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Akun {label} Terhubung</h2>
        {accounts.length === 0 ? (
          <div className="card text-center text-sm text-slate-500">
            {isIg ? (
              <>
                Belum ada akun Instagram tersinkron. Pastikan akun Instagram sudah Professional
                (Business/Creator) dan terhubung ke Facebook Page,{" "}
                <Link href="/accounts" className="font-medium text-brand-600">
                  hubungkan akun Facebook
                </Link>
                , lalu klik “Sinkronkan Instagram dari Page”.
              </>
            ) : (
              <>Belum ada akun Threads terhubung. Klik “Connect Threads” untuk login di halaman resmi Threads.</>
            )}
          </div>
        ) : (
          accounts.map((account) => (
            <div key={account.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  {account.profilePictureUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={account.profilePictureUrl} alt="" className="h-12 w-12 rounded-full object-cover" />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-700">
                      {account.username.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <p className="font-semibold">
                      @{account.username}
                      {account.name ? <span className="font-normal text-slate-500"> · {account.name}</span> : null}
                    </p>
                    <p className="text-sm text-slate-500">{account.detail}</p>
                    <div className="mt-1 flex flex-wrap gap-2">
                      <span
                        className={`badge ${account.isActive ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-700"}`}
                      >
                        {account.isActive ? "Aktif" : "Nonaktif"}
                      </span>
                      <span className="badge bg-blue-100 text-blue-800">{account.tokenNote}</span>
                      <span className="badge bg-slate-100 text-slate-700">
                        Sinkron terakhir: {formatDateTime(account.lastSyncedAt)}
                      </span>
                    </div>
                  </div>
                </div>
                <SocialAccountActions platform={platform} accountId={account.id} isActive={account.isActive} />
              </div>
            </div>
          ))
        )}
      </section>

      <SocialPostComposer
        platform={platform}
        accounts={accounts.map((a) => ({ id: a.id, username: a.username, isActive: a.isActive }))}
      />

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Posting {label} Terakhir</h2>
        {posts.length === 0 ? (
          <div className="card text-center text-sm text-slate-500">Belum ada posting {label}.</div>
        ) : (
          posts.map((post) => (
            <div key={post.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-500">
                    {MEDIA_LABEL[post.mediaType] ?? post.mediaType} · {formatDateTime(post.createdAt)}
                    {post.scheduledAt ? ` · Jadwal: ${formatDateTime(post.scheduledAt)}` : ""}
                    {post.recurrence !== "NONE" ? ` · Diulang: ${post.recurrence}` : ""}
                  </p>
                  <p className="mt-1 line-clamp-3 whitespace-pre-wrap font-medium">
                    {post.caption || "(tanpa caption)"}
                  </p>
                  {post.mediaUrls.length > 0 && (
                    <p className="mt-1 break-all text-xs text-slate-400">{post.mediaUrls.join(" · ")}</p>
                  )}
                  <ul className="mt-2 space-y-1 text-sm text-slate-600">
                    {post.targets.map((target) => (
                      <li key={target.id}>
                        @
                        {target.instagramAccount?.username ?? target.threadsAccount?.username ?? "?"} —{" "}
                        {TARGET_STATUS_LABEL[target.status] ?? target.status}
                        {target.publishedAt ? ` · ${formatDateTime(target.publishedAt)}` : ""}
                        {target.lastError ? (
                          <span className="text-red-600"> · Error: {target.lastError}</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
                <span className={`badge shrink-0 ${statusBadgeClass(post.status)}`}>
                  {POST_STATUS_LABEL[post.status] ?? post.status}
                </span>
              </div>
            </div>
          ))
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">
          {isIg ? "Aturan Auto-Komentar AI per Akun" : "Aturan Auto-Balasan AI per Akun"}
        </h2>
        {accounts.length === 0 ? (
          <div className="card text-center text-sm text-slate-500">
            Hubungkan akun {label} dulu untuk mengatur auto-balasan AI.
          </div>
        ) : (
          accounts.map((account) => (
            <SocialCommentRuleForm
              key={account.id}
              platform={platform}
              account={{
                id: account.id,
                username: account.username,
                rule: account.rule
                  ? {
                      enabled: account.rule.enabled,
                      keywords: account.rule.keywords,
                      tone: account.rule.tone,
                      language: account.rule.language,
                      maxPerHour: account.rule.maxPerHour,
                      maxPerDay: account.rule.maxPerDay,
                      bannedWords: account.rule.bannedWords,
                      approvalMode: account.rule.approvalMode,
                      delayMinSec: account.rule.delayMinSec,
                      delayMaxSec: account.rule.delayMaxSec,
                    }
                  : null,
              }}
            />
          ))
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Riwayat Komentar & Balasan {label}</h2>
        {logs.length === 0 ? (
          <div className="card text-center text-sm text-slate-500">
            Belum ada komentar tercatat. Aktifkan aturan di atas, lalu worker memeriksa komentar baru
            tiap menit.
          </div>
        ) : (
          logs.map((log) => (
            <div key={log.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-500">
                    @{log.instagramAccount?.username ?? log.threadsAccount?.username ?? "?"} ·{" "}
                    {log.authorName ? `@${log.authorName}` : "Pengunjung"} ·{" "}
                    {formatDateTime(log.createdAt)}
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
                <span
                  className={`badge shrink-0 ${statusBadgeClass(log.status === "SENT" ? "SUCCESS" : log.status)}`}
                >
                  {COMMENT_STATUS_LABEL[log.status] ?? log.status}
                </span>
              </div>
              <SocialCommentLogActions
                logId={log.id}
                status={log.status}
                initialReply={log.replyText ?? ""}
              />
            </div>
          ))
        )}
      </section>
    </div>
  );
}
