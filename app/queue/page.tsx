import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PostList } from "@/components/PostList";

export const dynamic = "force-dynamic";

export default async function QueuePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const posts = await prisma.post.findMany({
    where: { userId: user.id, status: { in: ["SCHEDULED", "QUEUED", "PUBLISHING"] } },
    orderBy: [{ scheduledAt: "asc" }, { createdAt: "asc" }],
    include: { targets: { include: { page: { select: { name: true } } } } },
  });
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Antrean Konten</h1>
        <p className="text-sm text-slate-500">
          Posting yang menunggu jadwal atau sedang diproses worker BullMQ. Kegagalan API dicoba ulang otomatis
          hingga 3 kali dengan jeda bertambah (exponential backoff).
        </p>
      </div>
      <PostList posts={posts} emptyText="Antrean kosong. Semua posting sudah diproses." />
    </div>
  );
}
