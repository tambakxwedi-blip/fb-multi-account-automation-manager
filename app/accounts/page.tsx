import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AccountActions } from "@/components/AccountActions";
import { formatDateTime } from "@/components/format";

export const dynamic = "force-dynamic";

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ connected?: string; error?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const params = await searchParams;

  const accounts = await prisma.facebookAccount.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    include: { _count: { select: { pages: true } } },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Akun Facebook</h1>
          <p className="text-sm text-slate-500">
            Setiap akun terhubung lewat Meta OAuth resmi dan terpisah token, Page, jadwal, serta riwayatnya.
          </p>
        </div>
        <a href="/api/facebook/connect" className="btn">+ Connect Facebook</a>
      </div>

      {params.connected && (
        <p className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">
          Akun <strong>{params.connected}</strong> berhasil terhubung dan Page-nya sudah disinkronkan.
        </p>
      )}
      {params.error && (
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{params.error}</p>
      )}

      {accounts.length === 0 ? (
        <div className="card text-center">
          <p className="font-medium">Belum ada akun Facebook terhubung.</p>
          <p className="mt-1 text-sm text-slate-500">
            Klik “Connect Facebook”, login di halaman resmi Facebook, lalu setujui izin Page yang diminta.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {accounts.map((account) => {
            const expired = account.tokenExpiresAt ? account.tokenExpiresAt < new Date() : false;
            return (
              <div key={account.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    {account.pictureUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={account.pictureUrl} alt="" className="h-12 w-12 rounded-full object-cover" />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-700">
                        {account.name.slice(0, 1)}
                      </div>
                    )}
                    <div>
                      <p className="font-semibold">{account.name}</p>
                      <p className="text-sm text-slate-500">
                        ID: {account.fbUserId}
                        {account.email ? ` · ${account.email}` : ""}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-2">
                        <span className={`badge ${account.isActive ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-700"}`}>
                          {account.isActive ? "Aktif" : "Nonaktif"}
                        </span>
                        <span className={`badge ${expired ? "bg-red-100 text-red-800" : "bg-blue-100 text-blue-800"}`}>
                          {expired ? "Token kedaluwarsa — hubungkan ulang" : "Terhubung"}
                        </span>
                        <span className="badge bg-slate-100 text-slate-700">{account._count.pages} Page</span>
                      </div>
                    </div>
                  </div>
                  <AccountActions accountId={account.id} isActive={account.isActive} />
                </div>
                <dl className="mt-4 grid gap-2 text-sm text-slate-600 sm:grid-cols-3">
                  <div>
                    <dt className="text-slate-400">Masa berlaku token</dt>
                    <dd>{account.tokenExpiresAt ? formatDateTime(account.tokenExpiresAt) : "Tidak diketahui / jangka panjang"}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Sinkronisasi Page terakhir</dt>
                    <dd>{formatDateTime(account.lastSyncedAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Izin (scopes)</dt>
                    <dd className="break-words">{account.scopes.length ? account.scopes.join(", ") : "—"}</dd>
                  </div>
                </dl>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
