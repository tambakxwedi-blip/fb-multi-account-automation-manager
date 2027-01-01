"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "./api";

export interface ComposerPage {
  id: string;
  name: string;
  pageId: string;
  pictureUrl: string | null;
  isEnabled: boolean;
  accountName: string;
  accountActive: boolean;
}

export function PostComposer({ pages }: { pages: ComposerPage[] }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [mediaType, setMediaType] = useState<"NONE" | "IMAGE" | "VIDEO">("NONE");
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaPath, setMediaPath] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [mode, setMode] = useState<"draft" | "schedule" | "publish">("schedule");
  const [scheduledAt, setScheduledAt] = useState("");
  const [recurrence, setRecurrence] = useState("NONE");
  const [intervalHours, setIntervalHours] = useState(24);
  const [recurrenceEndsAt, setRecurrenceEndsAt] = useState("");
  const [topic, setTopic] = useState("");
  const [tone, setTone] = useState("santai");
  const [aiNote, setAiNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const selectedPages = useMemo(() => pages.filter((p) => selected.includes(p.id)), [pages, selected]);

  function togglePage(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function generateCaption() {
    if (!topic.trim()) {
      setError("Isi topik dulu untuk membuat caption");
      return;
    }
    setBusy("ai");
    setError("");
    try {
      const data = await apiFetch("/api/ai/caption", {
        method: "POST",
        body: JSON.stringify({ topic, tone, language: "id" }),
      });
      setMessage(data.caption);
      setAiNote(data.note || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat caption");
    } finally {
      setBusy("");
    }
  }

  async function uploadFile(file: File) {
    setBusy("upload");
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      const data = await apiFetch("/api/upload", { method: "POST", body: form });
      setMediaPath(data.mediaPath);
      setMediaType(data.mediaType);
      setMediaUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload gagal");
    } finally {
      setBusy("");
    }
  }

  async function submit() {
    setError("");
    if (selected.length === 0) return setError("Pilih minimal satu Page tujuan");
    if (mediaType === "NONE" && !message.trim()) return setError("Isi teks posting");
    if (mediaType !== "NONE" && !mediaUrl && !mediaPath) return setError("Isi URL media atau upload file");
    if (mode === "schedule" && !scheduledAt) return setError("Pilih waktu jadwal");

    setBusy("submit");
    try {
      const data = await apiFetch("/api/posts", {
        method: "POST",
        body: JSON.stringify({
          message,
          mediaType,
          mediaUrl: mediaUrl || null,
          mediaPath: mediaPath || null,
          pageIds: selected,
          mode,
          scheduledAt: mode === "schedule" ? new Date(scheduledAt).toISOString() : null,
          recurrence,
          recurrenceIntervalHours: recurrence === "INTERVAL_HOURS" ? intervalHours : null,
          recurrenceEndsAt: recurrenceEndsAt ? new Date(recurrenceEndsAt).toISOString() : null,
        }),
      });
      router.push(`/posts/${data.post.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan posting");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="card space-y-5 lg:col-span-3">
        <div>
          <label className="label" htmlFor="message">Teks / caption posting</label>
          <textarea
            id="message"
            className="input min-h-32"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Tulis caption di sini…"
          />
          <p className="mt-1 text-right text-xs text-slate-400">{message.length} karakter</p>
        </div>

        <div className="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
          <p className="text-sm font-semibold">Caption otomatis</p>
          <p className="text-xs text-slate-500">
            Memakai AI (OpenAI) bila <code>OPENAI_API_KEY</code> diatur; bila tidak, generator template lokal.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              className="input flex-1"
              placeholder="Topik, mis. promo kopi susu buy 1 get 1"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
            <select className="input sm:w-40" value={tone} onChange={(e) => setTone(e.target.value)}>
              <option value="santai">Santai</option>
              <option value="profesional">Profesional</option>
              <option value="promosi">Promosi</option>
              <option value="inspiratif">Inspiratif</option>
            </select>
            <button type="button" className="btn-secondary" disabled={busy === "ai"} onClick={generateCaption}>
              {busy === "ai" ? "Membuat…" : "Buat Caption + Hashtag"}
            </button>
          </div>
          {aiNote && <p className="mt-2 text-xs text-slate-500">{aiNote}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="mediaType">Jenis media</label>
            <select
              id="mediaType"
              className="input"
              value={mediaType}
              onChange={(e) => setMediaType(e.target.value as typeof mediaType)}
            >
              <option value="NONE">Teks saja</option>
              <option value="IMAGE">Gambar</option>
              <option value="VIDEO">Video</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="upload">Upload gambar/video (maks 50 MB)</label>
            <input
              id="upload"
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/quicktime,video/webm"
              className="input"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadFile(file);
              }}
            />
            {busy === "upload" && <p className="mt-1 text-xs text-slate-500">Mengunggah…</p>}
            {mediaPath && <p className="mt-1 break-all text-xs text-green-700">Terupload: {mediaPath}</p>}
          </div>
        </div>
        {mediaType !== "NONE" && (
          <div>
            <label className="label" htmlFor="mediaUrl">…atau URL media publik</label>
            <input
              id="mediaUrl"
              className="input"
              placeholder="https://contoh.com/gambar.jpg"
              value={mediaUrl}
              onChange={(e) => {
                setMediaUrl(e.target.value);
                if (e.target.value) setMediaPath("");
              }}
            />
          </div>
        )}

        <div>
          <p className="label">Page tujuan ({selected.length} dipilih)</p>
          {pages.length === 0 ? (
            <p className="text-sm text-slate-500">Belum ada Page. Hubungkan akun Facebook terlebih dahulu.</p>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg ring-1 ring-slate-200">
              {pages.map((page) => {
                const disabled = !page.isEnabled || !page.accountActive;
                return (
                  <label
                    key={page.id}
                    className={`flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50 ${disabled ? "opacity-50" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={selected.includes(page.id)}
                      disabled={disabled}
                      onChange={() => togglePage(page.id)}
                    />
                    {page.pictureUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={page.pictureUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
                    ) : (
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-700">
                        {page.name.slice(0, 1)}
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{page.name}</span>
                      <span className="block text-xs text-slate-500">
                        Akun: {page.accountName}
                        {disabled ? " · nonaktif" : ""}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="mode">Mode publikasi</label>
            <select id="mode" className="input" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
              <option value="draft">Simpan draf</option>
              <option value="schedule">Jadwalkan</option>
              <option value="publish">Terbitkan sekarang</option>
            </select>
          </div>
          {mode === "schedule" && (
            <div>
              <label className="label" htmlFor="scheduledAt">Waktu terbit</label>
              <input
                id="scheduledAt"
                type="datetime-local"
                className="input"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
              />
            </div>
          )}
          <div>
            <label className="label" htmlFor="recurrence">Pengulangan</label>
            <select id="recurrence" className="input" value={recurrence} onChange={(e) => setRecurrence(e.target.value)}>
              <option value="NONE">Tidak berulang</option>
              <option value="DAILY">Setiap hari</option>
              <option value="WEEKLY">Setiap minggu</option>
              <option value="INTERVAL_HOURS">Setiap N jam</option>
            </select>
          </div>
          {recurrence === "INTERVAL_HOURS" && (
            <div>
              <label className="label" htmlFor="interval">Interval (jam)</label>
              <input
                id="interval"
                type="number"
                min={1}
                max={720}
                className="input"
                value={intervalHours}
                onChange={(e) => setIntervalHours(Number(e.target.value))}
              />
            </div>
          )}
          {recurrence !== "NONE" && (
            <div>
              <label className="label" htmlFor="recurrenceEndsAt">Berakhir pada (opsional)</label>
              <input
                id="recurrenceEndsAt"
                type="datetime-local"
                className="input"
                value={recurrenceEndsAt}
                onChange={(e) => setRecurrenceEndsAt(e.target.value)}
              />
            </div>
          )}
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button className="btn w-full" disabled={busy === "submit"} onClick={submit}>
          {busy === "submit"
            ? "Menyimpan…"
            : mode === "draft"
              ? "Simpan Draf"
              : mode === "schedule"
                ? "Jadwalkan Posting"
                : "Terbitkan Sekarang"}
        </button>
      </div>

      <div className="lg:col-span-2">
        <div className="card sticky top-4">
          <h2 className="font-semibold">Preview</h2>
          <p className="text-xs text-slate-500">Perkiraan tampilan di Facebook Page.</p>
          <div className="mt-4 rounded-xl ring-1 ring-slate-200">
            <div className="flex items-center gap-3 p-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-500 font-bold text-white">
                {(selectedPages[0]?.name ?? "F").slice(0, 1)}
              </span>
              <div>
                <p className="text-sm font-semibold">{selectedPages[0]?.name ?? "Nama Page"}</p>
                <p className="text-xs text-slate-500">
                  {mode === "schedule" && scheduledAt
                    ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date(scheduledAt))
                    : "Baru saja"}{" "}
                  · 🌐
                </p>
              </div>
            </div>
            <p className="whitespace-pre-wrap px-3 pb-3 text-sm">
              {message || <span className="text-slate-400">Caption akan muncul di sini…</span>}
            </p>
            {mediaType === "IMAGE" && mediaUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={mediaUrl} alt="Preview gambar" className="max-h-80 w-full object-cover" />
            )}
            {mediaType === "VIDEO" && mediaUrl && (
              <video src={mediaUrl} controls className="max-h-80 w-full bg-black" />
            )}
            {mediaType !== "NONE" && mediaPath && (
              <div className="flex h-40 items-center justify-center bg-slate-100 text-sm text-slate-500">
                {mediaType === "IMAGE" ? "🖼️ Gambar terupload" : "🎬 Video terupload"}: {mediaPath}
              </div>
            )}
            <div className="flex justify-around border-t border-slate-100 py-2 text-sm text-slate-500">
              <span>👍 Suka</span>
              <span>💬 Komentar</span>
              <span>↗️ Bagikan</span>
            </div>
          </div>
          <p className="mt-3 text-sm text-slate-600">
            Tujuan:{" "}
            {selectedPages.length ? selectedPages.map((p) => p.name).join(", ") : "belum ada Page dipilih"}
          </p>
        </div>
      </div>
    </div>
  );
}
