import Link from "next/link";
import { formatDateTime, POST_STATUS_LABEL, statusBadgeClass } from "./format";

export interface PostListItem {
  id: string;
  message: string;
  mediaType: string;
  status: string;
  scheduledAt: Date | null;
  createdAt: Date;
  targets: { id: string; status: string; page: { name: string } }[];
}

export function PostList({ posts, emptyText }: { posts: PostListItem[]; emptyText: string }) {
  if (posts.length === 0) {
    return <div className="card text-center text-sm text-slate-500">{emptyText}</div>;
  }
  return (
    <div className="space-y-3">
      {posts.map((post) => (
        <Link key={post.id} href={`/posts/${post.id}`} className="card block transition hover:ring-brand-100">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 whitespace-pre-wrap font-medium">
                {post.message || "(posting media tanpa teks)"}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                {post.mediaType === "IMAGE" ? "🖼️ Gambar" : post.mediaType === "VIDEO" ? "🎬 Video" : "📝 Teks"}
                {" · Tujuan: "}
                {post.targets.map((t) => t.page.name).join(", ") || "—"}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {post.scheduledAt
                  ? `Jadwal: ${formatDateTime(post.scheduledAt)}`
                  : `Dibuat: ${formatDateTime(post.createdAt)}`}
                {" · "}
                {post.targets.filter((t) => t.status === "SUCCESS").length}/{post.targets.length} Page berhasil
              </p>
            </div>
            <span className={`badge ${statusBadgeClass(post.status)}`}>
              {POST_STATUS_LABEL[post.status] ?? post.status}
            </span>
          </div>
        </Link>
      ))}
    </div>
  );
}
