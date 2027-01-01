"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "./api";

/** Tombol sinkronisasi akun Instagram dari Page terhubung. */
export function SyncInstagramButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  return (
    <div>
      <button
        className="btn"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          setMessage("");
          try {
            const data = await apiFetch("/api/instagram/accounts", { method: "POST" });
            setMessage(
              data.synced > 0
                ? `${data.synced} akun Instagram Professional tersinkron dari ${data.pageCount} Page.`
                : `Tidak ditemukan akun Instagram Professional pada ${data.pageCount} Page. Pastikan akun IG sudah Business/Creator dan terhubung ke Page.`,
            );
            if (Array.isArray(data.errors) && data.errors.length > 0) {
              setError(data.errors.join(" · "));
            }
            router.refresh();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Sinkronisasi gagal");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Menyinkronkan…" : "Sinkronkan Instagram dari Page"}
      </button>
      {message && <p className="mt-2 text-sm text-green-700">{message}</p>}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}

/** Aktif/nonaktif + hapus koneksi akun Instagram/Threads. */
export function SocialAccountActions({
  platform,
  accountId,
  isActive,
}: {
  platform: "INSTAGRAM" | "THREADS";
  accountId: string;
  isActive: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const base = platform === "INSTAGRAM" ? "/api/instagram/accounts" : "/api/threads/accounts";
  const label = platform === "INSTAGRAM" ? "Instagram" : "Threads";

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
          onClick={() =>
            run("toggle", () =>
              apiFetch(`${base}/${accountId}`, {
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
            if (
              !window.confirm(
                `Hapus koneksi akun ${label} ini dari aplikasi? Data lokal (jadwal, aturan, riwayat) akun ini ikut terhapus.`,
              )
            )
              return;
            void run("delete", () => apiFetch(`${base}/${accountId}`, { method: "DELETE" }));
          }}
        >
          Hapus Koneksi
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
