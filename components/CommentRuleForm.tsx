"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "./api";

export interface RulePage {
  id: string;
  name: string;
  accountName: string;
  rule: {
    enabled: boolean;
    keywords: string[];
    tone: string;
    language: string;
    maxPerHour: number;
    maxPerDay: number;
    bannedWords: string[];
    approvalMode: string;
    delayMinSec: number;
    delayMaxSec: number;
  } | null;
}

function splitList(value: string) {
  return value.split(",").map((v) => v.trim()).filter(Boolean);
}

export function CommentRuleForm({ page }: { page: RulePage }) {
  const router = useRouter();
  const r = page.rule;
  const [enabled, setEnabled] = useState(r?.enabled ?? false);
  const [keywords, setKeywords] = useState((r?.keywords ?? []).join(", "));
  const [tone, setTone] = useState(r?.tone ?? "ramah");
  const [language, setLanguage] = useState(r?.language ?? "id");
  const [maxPerHour, setMaxPerHour] = useState(r?.maxPerHour ?? 20);
  const [maxPerDay, setMaxPerDay] = useState(r?.maxPerDay ?? 100);
  const [bannedWords, setBannedWords] = useState((r?.bannedWords ?? []).join(", "));
  const [approvalMode, setApprovalMode] = useState(r?.approvalMode ?? "MANUAL");
  const [delayMinSec, setDelayMinSec] = useState(r?.delayMinSec ?? 30);
  const [delayMaxSec, setDelayMaxSec] = useState(r?.delayMaxSec ?? 180);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function save() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await apiFetch("/api/comments/rules", {
        method: "POST",
        body: JSON.stringify({
          pageId: page.id,
          enabled,
          keywords: splitList(keywords),
          tone,
          language,
          maxPerHour,
          maxPerDay,
          bannedWords: splitList(bannedWords),
          approvalMode,
          delayMinSec,
          delayMaxSec,
        }),
      });
      setMessage(enabled ? "Aturan tersimpan & aktif. Worker memeriksa komentar baru tiap menit." : "Aturan tersimpan (nonaktif).");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan aturan");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">{page.name}</p>
          <p className="text-sm text-slate-500">Akun: {page.accountName}</p>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          Auto-komentar AI aktif
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className="label">Kata kunci pemicu (pisah koma, kosong = semua)</label>
          <input className="input" placeholder="harga, promo, cara order" value={keywords} onChange={(e) => setKeywords(e.target.value)} />
        </div>
        <div>
          <label className="label">Nada/gaya balasan</label>
          <select className="input" value={tone} onChange={(e) => setTone(e.target.value)}>
            <option value="ramah">Ramah</option>
            <option value="santai">Santai</option>
            <option value="profesional">Profesional</option>
            <option value="promosi">Promosi</option>
            <option value="inspiratif">Inspiratif</option>
          </select>
        </div>
        <div>
          <label className="label">Bahasa balasan</label>
          <input className="input" value={language} onChange={(e) => setLanguage(e.target.value)} placeholder="id" />
        </div>
        <div>
          <label className="label">Maks balasan / jam</label>
          <input type="number" min={1} className="input" value={maxPerHour} onChange={(e) => setMaxPerHour(Number(e.target.value))} />
        </div>
        <div>
          <label className="label">Maks balasan / hari</label>
          <input type="number" min={1} className="input" value={maxPerDay} onChange={(e) => setMaxPerDay(Number(e.target.value))} />
        </div>
        <div>
          <label className="label">Mode persetujuan</label>
          <select className="input" value={approvalMode} onChange={(e) => setApprovalMode(e.target.value)}>
            <option value="MANUAL">Manual (saya setujui dulu)</option>
            <option value="AUTO">Otomatis (langsung kirim)</option>
          </select>
        </div>
        <div>
          <label className="label">Jeda balasan min (detik)</label>
          <input type="number" min={0} className="input" value={delayMinSec} onChange={(e) => setDelayMinSec(Number(e.target.value))} />
        </div>
        <div>
          <label className="label">Jeda balasan maks (detik)</label>
          <input type="number" min={0} className="input" value={delayMaxSec} onChange={(e) => setDelayMaxSec(Number(e.target.value))} />
        </div>
        <div>
          <label className="label">Kata terlarang (pisah koma)</label>
          <input className="input" placeholder="kata yang memicu persetujuan manual" value={bannedWords} onChange={(e) => setBannedWords(e.target.value)} />
        </div>
      </div>

      {message && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{message}</p>}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button className="btn" disabled={busy} onClick={save}>
        {busy ? "Menyimpan…" : "Simpan Aturan"}
      </button>
    </div>
  );
}
