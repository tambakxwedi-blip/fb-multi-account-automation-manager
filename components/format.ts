export function formatDateTime(value: Date | string | null | undefined) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export const POST_STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draf",
  SCHEDULED: "Terjadwal",
  QUEUED: "Dalam antrean",
  PUBLISHING: "Menerbitkan…",
  PUBLISHED: "Terbit",
  PARTIAL: "Terbit sebagian",
  FAILED: "Gagal",
  CANCELLED: "Dibatalkan",
};

export const TARGET_STATUS_LABEL: Record<string, string> = {
  PENDING: "Menunggu",
  QUEUED: "Dalam antrean",
  PUBLISHING: "Menerbitkan…",
  SUCCESS: "Berhasil",
  FAILED: "Gagal",
};

export function statusBadgeClass(status: string) {
  if (["PUBLISHED", "SUCCESS"].includes(status)) return "bg-green-100 text-green-800";
  if (["FAILED"].includes(status)) return "bg-red-100 text-red-800";
  if (["PARTIAL"].includes(status)) return "bg-amber-100 text-amber-800";
  if (["SCHEDULED", "QUEUED", "PUBLISHING", "PENDING"].includes(status)) return "bg-blue-100 text-blue-800";
  return "bg-slate-200 text-slate-700";
}
