import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PostList } from "@/components/PostList";

export const dynamic = "force-dynamic";

export default async function PostsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const posts = await prisma.post.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { targets: { include: { page: { select: { name: true } } } } },
  });
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Posting</h1>
          <p className="text-sm text-slate-500">Semua draf, jadwal, dan riwayat publikasi Anda.</p>
        </div>
        <Link href="/posts/new" className="btn">Buat Posting</Link>
      </div>
      <PostList posts={posts} emptyText="Belum ada posting. Buat posting pertama Anda." />
    </div>
  );
}
