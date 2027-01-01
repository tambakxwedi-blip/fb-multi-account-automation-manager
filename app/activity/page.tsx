import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/components/format";

export const dynamic = "force-dynamic";

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ accountId?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { accountId } = await searchParams;

  const accounts = await prisma.facebookAccount.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true },
  });
  const logs = await prisma.auditLog.findMany({
    where: { userId: user.id, ...(accountId ? { facebookAccountId: accountId } : {}) },
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { facebookAccount: { select: { name: true } } },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Riwayat Aktivitas</h1>
        <p className="text-sm text-slate-500">Audit log per akun Facebook dan aktivitas aplikasi Anda.</p>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-2">
        <div>
          <label className="label" htmlFor="accountId">Filter akun Facebook</label>
          <select id="accountId" name="accountId" className="input" defaultValue={accountId ?? ""}>
            <option value="">Semua akun</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </div>
        <button className="btn-secondary" type="submit">Terapkan</button>
      </form>

      <div className="card">
        {logs.length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada aktivitas tercatat.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {logs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium">{log.action}</p>
                  <p className="text-slate-500">
                    {log.facebookAccount ? `Akun: ${log.facebookAccount.name}` : "Aktivitas aplikasi"}
                    {log.entity ? ` · ${log.entity}` : ""}
                  </p>
                  {log.metadata != null && (
                    <p className="mt-1 max-w-xl break-words text-xs text-slate-400">
                      {JSON.stringify(log.metadata)}
                    </p>
                  )}
                </div>
                <span className="text-xs text-slate-400">{formatDateTime(log.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
