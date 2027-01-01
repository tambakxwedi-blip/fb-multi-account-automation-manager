"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "./api";

export function CommentLogActions({
  logId,
  status,
  initialReply,
}: {
  logId: string;
  status: string;
  initialReply: string;
}) {
  const router = useRouter();
  const [replyText, setReplyText] = useState(initialReply);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function run(action: "approve" | "reject" | "retry") {
    setBusy(action);
    setError("");
    try {
      await apiFetch(`/api/comments/${logId}`, {
        method: "POST",
        body: JSON.stringify({ action, replyText: editing ? replyText : undefined }),
      });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setBusy("");
    }
  }

  if (status === "SENT" || status === "SKIPPED" || status === "REJECTED") return null;

  return (
    <div className="mt-3 space-y-2">
      {editing && (
        <textarea className="input min-h-20" value={replyText} onChange={(e) => setReplyText(e.target.value)} />
      )}
      <div className="flex flex-wrap gap-2">
        {status === "PENDING_APPROVAL" && (
          <>
            <button className="btn" disabled={!!busy} onClick={() => run("approve")}>
              {busy === "approve" ? "Mengantrekan…" : "Setujui & Kirim"}
            </button>
            <button className="btn-secondary" disabled={!!busy} onClick={() => setEditing(!editing)}>
              {editing ? "Tutup Editor" : "Edit Balasan"}
            </button>
            <button className="btn-danger" disabled={!!busy} onClick={() => run("reject")}>
              Tolak
            </button>
          </>
        )}
        {status === "FAILED" && (
          <button className="btn" disabled={!!busy} onClick={() => run("retry")}>
            {busy === "retry" ? "Mengantrekan…" : "Coba Kirim Lagi"}
          </button>
        )}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

export function PollCommentsButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  return (
    <div>
      <button
        className="btn-secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          setMessage("");
          try {
            const data = await apiFetch("/api/comments", { method: "POST" });
            const created = (data.results as { created?: number }[]).reduce((a, r) => a + (r.created ?? 0), 0);
            setMessage(`Pemeriksaan selesai. ${created} komentar baru tercatat.`);
            router.refresh();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Pemeriksaan gagal");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Memeriksa…" : "Periksa Komentar Baru Sekarang"}
      </button>
      {message && <p className="mt-2 text-sm text-green-700">{message}</p>}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
