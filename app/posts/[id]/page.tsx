import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PostActions } from "@/components/PostActions";
import {
  formatDateTime,
  POST_STATUS_LABEL,
  statusBadgeClass,
  TARGET_STATUS_LABEL,
} from "@/components/format";

export const dynamic = "force-dynamic";

const RECURRENCE_LABEL: Record<string, string> = {
  NONE: "Tidak berulang",
  DAILY: "Setiap hari",
  WEEKLY: "Setiap minggu",
  INTERVAL_HOURS: "Interval jam",
};

export default async function PostDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  const post = await prisma.post.findFirst({
    where: { id, userId: user.id },
    include: {
      targets: {
        include: {
          page: {
            include: { facebookAccount: { select: { name: true } } },
          },
        },
      },
    },
  });
  if (!post) notFound();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Detail Posting</h1>
          <p className="text-sm text-slate-500">
            Dibuat {formatDateTime(post.createdAt)}
            {post.scheduledAt ? ` · Jadwal ${formatDateTime(post.scheduledAt)}` : ""}
          </p>
        </div>
        <span className={`badge ${statusBadgeClass(post.status)}`}>
          {POST_STATUS_LABEL[post.status] ?? post.status}
        </span>
      </div>

      <div className="card space-y-4">
        <p className="whitespace-pre-wrap">{post.message || "(tanpa teks)"}</p>
        {post.mediaType === "IMAGE" && post.mediaUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={post.mediaUrl} alt="Media posting" className="max-h-96 rounded-lg object-cover" />
        )}
        {post.mediaType === "VIDEO" && post.mediaUrl && (
          <video src={post.mediaUrl} controls className="max-h-96 rounded-lg bg-black" />
        )}
        {(post.mediaUrl || post.mediaPath) && (
          <p className="break-all text-sm text-slate-500">
            Media ({post.mediaType}): {post.mediaUrl || post.mediaPath}
          </p>
        )}
        <p className="text-sm text-slate-500">
          Pengulangan: {RECURRENCE_LABEL[post.recurrence]}
          {post.recurrence === "INTERVAL_HOURS" && post.recurrenceIntervalHours
            ? ` (setiap ${post.recurrenceIntervalHours} jam)`
            : ""}
          {post.recurrenceEndsAt ? ` · berakhir ${formatDateTime(post.recurrenceEndsAt)}` : ""}
        </p>
        <PostActions postId={post.id} status={post.status} />
      </div>

      <div className="card">
        <h2 className="font-semibold">Status per Page</h2>
        <div className="mt-3 divide-y divide-slate-100">
          {post.targets.map((target) => (
            <div key={target.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
              <div>
                <p className="font-medium">{target.page.name}</p>
                <p className="text-slate-500">
                  Akun: {target.page.facebookAccount.name} · ID Page: {target.page.pageId}
                </p>
                {target.fbPostId && <p className="text-slate-500">ID posting Facebook: {target.fbPostId}</p>}
                {target.publishedAt && <p className="text-slate-500">Terbit: {formatDateTime(target.publishedAt)}</p>}
                {target.lastError && <p className="mt-1 text-red-600">Error: {target.lastError}</p>}
              </div>
              <div className="text-right">
                <span className={`badge ${statusBadgeClass(target.status)}`}>
                  {TARGET_STATUS_LABEL[target.status] ?? target.status}
                </span>
                <p className="mt-1 text-xs text-slate-400">{target.attempts} percobaan</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
