import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PostComposer } from "@/components/PostComposer";

export const dynamic = "force-dynamic";

export default async function NewPostPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const pages = await prisma.facebookPage.findMany({
    where: { userId: user.id },
    orderBy: [{ facebookAccount: { name: "asc" } }, { name: "asc" }],
    include: { facebookAccount: { select: { name: true, isActive: true } } },
  });
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Buat Posting</h1>
        <p className="text-sm text-slate-500">
          Pilih satu atau banyak Page, tambahkan media, lalu simpan draf, jadwalkan, atau terbitkan sekarang.
        </p>
      </div>
      <PostComposer
        pages={pages.map((p) => ({
          id: p.id,
          name: p.name,
          pageId: p.pageId,
          pictureUrl: p.pictureUrl,
          isEnabled: p.isEnabled,
          accountName: p.facebookAccount.name,
          accountActive: p.facebookAccount.isActive,
        }))}
      />
    </div>
  );
}
