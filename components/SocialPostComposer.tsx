"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "./api";

export interface SocialAccountOption {
  id: string;
  username: string;
  isActive: boolean;
}

/**
 * Composer posting Instagram/Threads.
 * Media WAJIB URL publik: server Meta mengambil file dari URL tersebut,
 * sehingga file lokal/upload tidak bisa dipakai untuk IG/Threads.
 */
export function SocialPostComposer({
  platform,
  accounts,
}: {
  platform: "INSTAGRAM" | "THREADS";
  accounts: SocialAccountOption[];
}) {
  const router = useRouter();
  const label = platform === "INSTAGRAM" ? "Instagram" : "Threads";
  const [caption, setCaption] = useState("");
  const [topic, setTopic] = useState("");
  const [tone, setTone] = useState("santai");
  const [mediaType, setMediaType] = useState(platform === "INSTAGRAM" ? "IMAGE" : "TEXT");
  const [mediaUrlsText, setMediaUrlsText] = useState("");
  const [selected, setSelected] = useState<string[]>(
    accounts.filter((a) => a.isActive).map((a) => a.id),
  );
  const [mode, setMode] = useState("publish");
  const [scheduledAt, setScheduledAt] = useState("");
  const [recurrence, setRecurrence] = useState("NONE");
  const [intervalHours, setIntervalHours] = useState(24);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [aiNote, setAiNote] = useState("");

  function toggle(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function generateCaption() {
    if (!topic.trim()) {
      setError("Isi topik dulu untuk membuat caption AI.");
      return;
    }
    setBusy("ai");
    setError("");
    try {
      const data = await apiFetch("/api/ai/caption", {
        method: "POST",
        body: JSON.stringify({ topic, tone, language: "id", platform }),
      });
      setCaption(data.caption);
      setAiNote(data.note ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat caption");
    } finally {
      setBusy("");
    }
  }

  async function submit() {
    setBusy("submit");
    setError("");
    setMessage("");
    try {
      const mediaUrls = mediaUrlsText
        .split("\n")
        .map((u) => u.trim())
        .filter(Boolean);
      await apiFetch(platform === "INSTAGRAM" ? "/api/instagram/posts" : "/api/threads/posts", {
        method: "POST",
        body: JSON.stringify({
          caption,
          mediaType,
          mediaUrls,
          accountIds: selected,
          mode,
          scheduledAt: mode === "schedule" && scheduledAt ? new Date(scheduledAt).toISOString() : null,
          recurrence,
          recurrenceIntervalHours: recurrence === "INTERVAL_HOURS" ? intervalHours : null,
        }),
      });
      setMessage(
        mode === "draft"
          ? "Draf tersimpan."
          : mode === "schedule"
            ? "Posting terjadwal dan masuk antrean."
            : "Posting masuk antrean, worker akan menerbitkannya.",
      );
      setCaption("");
      setMediaUrlsText("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat posting");
    } finally {
      setBusy("");
    }
  }

  if (accounts.length === 0) return null;

  return (
    <div className="card space-y-4">
      <h2 className="font-semibold">Buat Posting {label}</h2>

      <div>
        <label className="label">Akun tujuan</label>
        <div className="flex flex-wrap gap-3">
          {accounts.map((account) => (
            <label key={account.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={selected.includes(account.id)}
                onChange={() => toggle(account.id)}
              />
              @{account.username}
              {!account.isActive && <span className="text-slate-400">(nonaktif)</span>}
            </label>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label">Jenis media</label>
          <select className="input" value={mediaType} onChange={(e) => setMediaType(e.target.value)}>
            {platform === "THREADS" && <option value="TEXT">Teks saja</option>}
            <option value="IMAGE">Gambar (URL publik)</option>
            <option value="VIDEO">
              {platform === "INSTAGRAM" ? "Video / Reels (URL publik)" : "Video (URL publik)"}
            </option>
            {platform === "INSTAGRAM" && <option value="CAROUSEL">Carousel (2–10 URL publik)</option>}
          </select>
        </div>
        <div>
          <label className="label">Mode</label>
          <select className="input" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="publish">Terbitkan sekarang</option>
            <option value="schedule">Jadwalkan</option>
            <option value="draft">Simpan draf</option>
          </select>
        </div>
      </div>

      {mediaType !== "TEXT" && (
        <div>
          <label className="label">
            URL media publik{mediaType === "CAROUSEL" ? " (satu URL per baris)" : ""}
          </label>
          <textarea
            className="input min-h-16"
            placeholder="https://contoh.com/gambar.jpg"
            value={mediaUrlsText}
            onChange={(e) => setMediaUrlsText(e.target.value)}
          />
          <p className="mt-1 text-xs text-slate-500">
            {label} mengambil media dari URL publik, jadi file lokal/upload tidak bisa dipakai.
            Pastikan URL bisa dibuka tanpa login.
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <div>
          <label className="label">Topik untuk caption AI</label>
          <input
            className="input"
            placeholder="mis. promo kopi susu akhir pekan"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />
        </div>
        <div>
          <label className="label">Gaya</label>
          <select className="input" value={tone} onChange={(e) => setTone(e.target.value)}>
            <option value="santai">Santai</option>
            <option value="profesional">Profesional</option>
            <option value="promosi">Promosi</option>
            <option value="inspiratif">Inspiratif</option>
          </select>
        </div>
        <button className="btn-secondary" disabled={!!busy} onClick={generateCaption}>
          {busy === "ai" ? "Membuat…" : "Buat Caption AI"}
        </button>
      </div>
      {aiNote && <p className="text-xs text-slate-500">{aiNote}</p>}

      <div>
        <label className="label">Caption / teks posting</label>
        <textarea
          className="input min-h-28"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder={`Tulis caption ${label}…`}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {mode === "schedule" && (
          <div>
            <label className="label">Waktu terbit</label>
            <input
              type="datetime-local"
              className="input"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
            />
          </div>
        )}
        <div>
          <label className="label">Pengulangan</label>
          <select className="input" value={recurrence} onChange={(e) => setRecurrence(e.target.value)}>
            <option value="NONE">Tidak diulang</option>
            <option value="DAILY">Setiap hari</option>
            <option value="WEEKLY">Setiap minggu</option>
            <option value="INTERVAL_HOURS">Setiap N jam</option>
          </select>
        </div>
        {recurrence === "INTERVAL_HOURS" && (
          <div>
            <label className="label">Interval (jam)</label>
            <input
              type="number"
              min={1}
              className="input"
              value={intervalHours}
              onChange={(e) => setIntervalHours(Number(e.target.value))}
            />
          </div>
        )}
      </div>

      {message && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{message}</p>}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button className="btn" disabled={!!busy || selected.length === 0} onClick={submit}>
        {busy === "submit" ? "Mengirim…" : `Kirim ke ${label}`}
      </button>
    </div>
  );
}
