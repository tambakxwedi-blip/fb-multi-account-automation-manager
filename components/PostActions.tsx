"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "./api";

export function PostActions({ postId, status }: { postId: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function run(action: string, fn: () => Promise<unknown>, redirectTo?: string) {
    setBusy(action);
    setError("");
    try {
      await fn();
      if (redirectTo) router.push(redirectTo);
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
        {["DRAFT", "SCHEDULED", "FAILED", "PARTIAL", "CANCELLED"].includes(status) && (
          <button
            className="btn"
            disabled={!!busy}
            onClick={() =>
              run(status === "FAILED" || status === "PARTIAL" ? "retry" : "publish", () =>
                apiFetch(`/api/posts/${postId}`, {
                  method: "POST",
                  body: JSON.stringify({ action: status === "FAILED" || status === "PARTIAL" ? "retry" : "publish" }),
                }),
              )
            }
          >
            {status === "FAILED" || status === "PARTIAL" ? "Coba Lagi Target Gagal" : "Terbitkan Sekarang"}
          </button>
        )}
        {["DRAFT", "SCHEDULED", "QUEUED"].includes(status) && (
          <button
            className="btn-secondary"
            disabled={!!busy}
            onClick={() =>
              run("cancel", () =>
                apiFetch(`/api/posts/${postId}`, { method: "POST", body: JSON.stringify({ action: "cancel" }) }),
              )
            }
          >
            Batalkan
          </button>
        )}
        <button
          className="btn-danger"
          disabled={!!busy}
          onClick={() => {
            if (!window.confirm("Hapus posting ini dari aplikasi? Posting yang sudah terbit di Facebook tidak ikut terhapus.")) return;
            void run("delete", () => apiFetch(`/api/posts/${postId}`, { method: "DELETE" }), "/posts");
          }}
        >
          Hapus
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
