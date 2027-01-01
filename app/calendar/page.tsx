import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateTime, POST_STATUS_LABEL, statusBadgeClass } from "@/components/format";

export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 2, 0, 23, 59, 59);
  const posts = await prisma.post.findMany({
    where: {
      userId: user.id,
      scheduledAt: { gte: start, lte: end },
      status: { in: ["SCHEDULED", "QUEUED", "PUBLISHING", "PUBLISHED", "PARTIAL", "FAILED"] },
    },
    orderBy: { scheduledAt: "asc" },
    include: { targets: { include: { page: { select: { name: true } } } } },
  });

  const byDay = new Map<string, typeof posts>();
  for (const post of posts) {
    if (!post.scheduledAt) continue;
    const key = post.scheduledAt.toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    byDay.set(key, [...(byDay.get(key) ?? []), post]);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Kalender Posting</h1>
          <p className="text-sm text-slate-500">Jadwal bulan ini dan bulan depan, dikelompokkan per hari.</p>
        </div>
        <Link href="/posts/new" className="btn">Buat Posting</Link>
      </div>

      {byDay.size === 0 ? (
        <div className="card text-center text-sm text-slate-500">
          Belum ada posting terjadwal pada periode ini.
        </div>
      ) : (
        [...byDay.entries()].map(([day, dayPosts]) => (
          <section key={day} className="space-y-2">
            <h2 className="font-semibold">{day}</h2>
            {dayPosts.map((post) => (
              <Link key={post.id} href={`/posts/${post.id}`} className="card flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-brand-600">{formatDateTime(post.scheduledAt)}</p>
                  <p className="line-clamp-2 whitespace-pre-wrap">{post.message || "(posting media tanpa teks)"}</p>
                  <p className="mt-1 text-sm text-slate-500">
                    {post.targets.map((t) => t.page.name).join(", ")}
                  </p>
                </div>
                <span className={`badge shrink-0 ${statusBadgeClass(post.status)}`}>
                  {POST_STATUS_LABEL[post.status] ?? post.status}
                </span>
              </Link>
            ))}
          </section>
        ))
      )}
    </div>
  );
}
