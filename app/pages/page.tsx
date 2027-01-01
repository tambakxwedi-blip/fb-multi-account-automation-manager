import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PageToggle } from "@/components/PageToggle";

export const dynamic = "force-dynamic";

export default async function PagesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const accounts = await prisma.facebookAccount.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    include: { pages: { orderBy: { name: "asc" } } },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Facebook Page</h1>
        <p className="text-sm text-slate-500">
          Page dikelompokkan per akun Facebook. Page nonaktif tidak akan menerima publikasi.
        </p>
      </div>

      {accounts.length === 0 ? (
        <div className="card text-center">
          <p className="font-medium">Belum ada akun Facebook.</p>
          <Link href="/accounts" className="btn mt-3">Hubungkan Akun</Link>
        </div>
      ) : (
        accounts.map((account) => (
          <section key={account.id} className="space-y-3">
            <h2 className="font-semibold">
              {account.name}{" "}
              <span className={`badge ${account.isActive ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-700"}`}>
                {account.isActive ? "Akun aktif" : "Akun nonaktif"}
              </span>
            </h2>
            {account.pages.length === 0 ? (
              <div className="card text-sm text-slate-500">
                Akun ini tidak mengelola Page, atau izin <code>pages_show_list</code> belum diberikan.
                Gunakan tombol “Sinkronkan Page” di halaman Akun setelah memberi izin.
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {account.pages.map((page) => {
                  const perms = Array.isArray(page.permissions) ? (page.permissions as string[]) : [];
                  return (
                    <div key={page.id} className="card">
                      <div className="flex items-center gap-3">
                        {page.pictureUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={page.pictureUrl} alt="" className="h-11 w-11 rounded-full object-cover" />
                        ) : (
                          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-700">
                            {page.name.slice(0, 1)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{page.name}</p>
                          <p className="text-xs text-slate-500">ID Page: {page.pageId}</p>
                          {page.category && <p className="text-xs text-slate-400">{page.category}</p>}
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className={`badge ${page.isEnabled ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-700"}`}>
                          {page.isEnabled ? "Aktif" : "Nonaktif"}
                        </span>
                        {perms.map((p) => (
                          <span key={p} className="badge bg-slate-100 text-slate-600">{p}</span>
                        ))}
                      </div>
                      <div className="mt-4">
                        <PageToggle pageId={page.id} isEnabled={page.isEnabled} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ))
      )}
    </div>
  );
}
