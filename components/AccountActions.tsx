"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "./api";

export function AccountActions({ accountId, isActive }: { accountId: string; isActive: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function run(action: string, fn: () => Promise<unknown>) {
    setBusy(action);
    setError("");
    try {
      await fn();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setBusy("");
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button
          className="btn-secondary"
          disabled={!!busy}
          onClick={() => run("sync", () => apiFetch(`/api/facebook/accounts/${accountId}/sync`, { method: "POST" }))}
        >
          {busy === "sync" ? "Menyinkronkan…" : "Sinkronkan Page"}
        </button>
        <button
          className="btn-secondary"
          disabled={!!busy}
          onClick={() =>
            run("toggle", () =>
              apiFetch(`/api/facebook/accounts/${accountId}`, {
                method: "PATCH",
                body: JSON.stringify({ isActive: !isActive }),
              }),
            )
          }
        >
          {isActive ? "Nonaktifkan" : "Aktifkan"}
        </button>
        <button
          className="btn-danger"
          disabled={!!busy}
          onClick={() => {
            if (!window.confirm("Hapus koneksi akun ini? Izin aplikasi akan dicabut di Facebook dan data lokal dihapus.")) return;
            void run("delete", () => apiFetch(`/api/facebook/accounts/${accountId}`, { method: "DELETE" }));
          }}
        >
          Hapus Koneksi
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
