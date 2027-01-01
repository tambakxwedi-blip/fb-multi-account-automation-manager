"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "./api";

const PROVIDERS = [
  { value: "OPENAI", label: "OpenAI", defaultModel: "gpt-4o-mini", hint: "API key dari platform.openai.com" },
  { value: "ANTHROPIC", label: "Anthropic (Claude)", defaultModel: "claude-sonnet-4-5", hint: "API key dari console.anthropic.com" },
  { value: "GEMINI", label: "Google Gemini", defaultModel: "gemini-2.5-flash", hint: "API key dari Google AI Studio" },
  {
    value: "CUSTOM",
    label: "OpenAI-compatible kustom",
    defaultModel: "gpt-4o-mini",
    hint: "OpenRouter, Groq, DeepSeek, Ollama lokal, dll. Isi base URL, mis. https://openrouter.ai/api/v1 atau http://localhost:11434/v1",
  },
] as const;

export function AiSettingsForm({
  initial,
  serverDefaultConfigured,
}: {
  initial: { provider: string; model: string; baseUrl: string | null; hasApiKey: boolean } | null;
  serverDefaultConfigured: boolean;
}) {
  const router = useRouter();
  const [provider, setProvider] = useState(initial?.provider ?? "OPENAI");
  const [model, setModel] = useState(initial?.model ?? "gpt-4o-mini");
  const [baseUrl, setBaseUrl] = useState(initial?.baseUrl ?? "");
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const current = PROVIDERS.find((p) => p.value === provider) ?? PROVIDERS[0];

  function payload() {
    return {
      provider,
      model,
      baseUrl: provider === "CUSTOM" ? baseUrl || null : null,
      apiKey: apiKey || null,
    };
  }

  async function run(action: string, fn: () => Promise<void>) {
    setBusy(action);
    setError("");
    setMessage("");
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="card max-w-2xl space-y-4">
      <div>
        <label className="label" htmlFor="provider">Provider AI aktif</label>
        <select
          id="provider"
          className="input"
          value={provider}
          onChange={(e) => {
            const next = e.target.value;
            setProvider(next);
            const found = PROVIDERS.find((p) => p.value === next);
            if (found) setModel(found.defaultModel);
          }}
        >
          {PROVIDERS.map((p) => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>
        <p className="mt-1 text-xs text-slate-500">{current.hint}</p>
      </div>

      {provider === "CUSTOM" && (
        <div>
          <label className="label" htmlFor="baseUrl">Base URL endpoint</label>
          <input
            id="baseUrl"
            className="input"
            placeholder="https://openrouter.ai/api/v1"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
          />
        </div>
      )}

      <div>
        <label className="label" htmlFor="model">Model</label>
        <input id="model" className="input" value={model} onChange={(e) => setModel(e.target.value)} />
      </div>

      <div>
        <label className="label" htmlFor="apiKey">
          API key {initial?.hasApiKey ? "(sudah tersimpan terenkripsi — kosongkan bila tidak diganti)" : ""}
        </label>
        <input
          id="apiKey"
          type="password"
          autoComplete="off"
          className="input"
          placeholder={initial?.hasApiKey ? "••••••••••••" : "Tempel API key di sini"}
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
        />
        <p className="mt-1 text-xs text-slate-500">
          API key disimpan terenkripsi AES-256-GCM, tidak pernah ditampilkan utuh atau ditulis ke log.
        </p>
      </div>

      {serverDefaultConfigured && !initial && (
        <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800">
          Server sudah memiliki <code>OPENAI_API_KEY</code> default. Pengaturan pribadi Anda di sini akan
          mengutamakan provider pilihan Anda.
        </p>
      )}
      {message && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{message}</p>}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="flex flex-wrap gap-2">
        <button
          className="btn"
          disabled={!!busy}
          onClick={() =>
            run("save", async () => {
              await apiFetch("/api/ai/settings", { method: "PUT", body: JSON.stringify(payload()) });
              setApiKey("");
              setMessage("Pengaturan AI tersimpan. Semua fitur AI (caption, hashtag, auto-komentar) memakai provider ini.");
              router.refresh();
            })
          }
        >
          {busy === "save" ? "Menyimpan…" : "Simpan Pengaturan"}
        </button>
        <button
          className="btn-secondary"
          disabled={!!busy}
          onClick={() =>
            run("test", async () => {
              const data = await apiFetch("/api/ai/settings", { method: "POST", body: JSON.stringify(payload()) });
              setMessage(`Tes koneksi berhasil. Respons model: “${data.sample}”`);
            })
          }
        >
          {busy === "test" ? "Menguji…" : "Tes Koneksi"}
        </button>
        {initial && (
          <button
            className="btn-danger"
            disabled={!!busy}
            onClick={() => {
              if (!window.confirm("Hapus pengaturan AI pribadi? Fitur AI akan memakai default server atau template lokal.")) return;
              void run("delete", async () => {
                await apiFetch("/api/ai/settings", { method: "DELETE" });
                setMessage("Pengaturan AI pribadi dihapus.");
                router.refresh();
              });
            }}
          >
            Hapus
          </button>
        )}
      </div>
    </div>
  );
}
