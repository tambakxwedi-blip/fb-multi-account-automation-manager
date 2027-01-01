import { prisma } from "./db";
import { decryptToken } from "./crypto";

/**
 * Lapisan provider AI yang bisa dikonfigurasi per pengguna.
 * Mendukung: OpenAI, Anthropic (Claude), Google Gemini, dan endpoint
 * OpenAI-compatible kustom (OpenRouter, Groq, DeepSeek, Ollama lokal, dll).
 * API key disimpan terenkripsi AES-256-GCM dan tidak pernah di-log.
 * Bila pengguna belum mengatur provider, OPENAI_API_KEY di .env dipakai
 * sebagai default server. Bila tidak ada juga, pemanggil memakai fallback
 * template lokal (dilabeli jujur bukan AI).
 */

export type AiProviderName = "OPENAI" | "ANTHROPIC" | "GEMINI" | "CUSTOM";

export interface AiConfig {
  provider: AiProviderName;
  model: string;
  baseUrl: string | null;
  apiKey: string;
  source: "user" | "server-env";
}

export const AI_PROVIDER_LABEL: Record<AiProviderName, string> = {
  OPENAI: "OpenAI",
  ANTHROPIC: "Anthropic (Claude)",
  GEMINI: "Google Gemini",
  CUSTOM: "OpenAI-compatible kustom",
};

export const AI_DEFAULT_MODEL: Record<AiProviderName, string> = {
  OPENAI: "gpt-4o-mini",
  ANTHROPIC: "claude-sonnet-4-5",
  GEMINI: "gemini-2.5-flash",
  CUSTOM: "gpt-4o-mini",
};

export async function getAiConfig(userId: string): Promise<AiConfig | null> {
  const settings = await prisma.aiSettings.findUnique({ where: { userId } });
  if (settings?.apiKeyEnc) {
    return {
      provider: settings.provider,
      model: settings.model,
      baseUrl: settings.baseUrl,
      apiKey: decryptToken(settings.apiKeyEnc),
      source: "user",
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      provider: "OPENAI",
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      baseUrl: null,
      apiKey: process.env.OPENAI_API_KEY,
      source: "server-env",
    };
  }
  return null;
}

async function openAiCompatible(config: AiConfig, system: string, user: string, json: boolean) {
  const base = (config.baseUrl || "https://api.openai.com/v1").replace(/\/$/, "");
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      ...(json ? { response_format: { type: "json_object" } } : {}),
      temperature: 0.8,
    }),
  });
  if (!res.ok) throw new Error(`Provider AI menolak permintaan (HTTP ${res.status})`);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("Respons AI kosong");
  return text;
}

async function anthropic(config: AiConfig, system: string, user: string) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": config.apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: 1024,
      system,
      messages: [{ role: "user", content: user }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic menolak permintaan (HTTP ${res.status})`);
  const data = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = data.content?.find((c) => c.type === "text")?.text?.trim();
  if (!text) throw new Error("Respons AI kosong");
  return text;
}

async function gemini(config: AiConfig, system: string, user: string, json: boolean) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "x-goog-api-key": config.apiKey, "content-type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: json ? { responseMimeType: "application/json" } : undefined,
    }),
  });
  if (!res.ok) throw new Error(`Gemini menolak permintaan (HTTP ${res.status})`);
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
  if (!text) throw new Error("Respons AI kosong");
  return text;
}

/** Panggil AI dengan konfigurasi eksplisit (dipakai juga untuk tes koneksi). */
export async function aiChatWithConfig(
  config: AiConfig,
  system: string,
  user: string,
  opts: { json?: boolean } = {},
): Promise<string> {
  const json = !!opts.json;
  if (config.provider === "ANTHROPIC") return anthropic(config, system, user);
  if (config.provider === "GEMINI") return gemini(config, system, user, json);
  return openAiCompatible(config, system, user, json);
}

/** Panggil AI memakai provider aktif pengguna. Null bila belum ada provider. */
export async function aiChat(
  userId: string,
  system: string,
  user: string,
  opts: { json?: boolean } = {},
): Promise<{ text: string; provider: AiProviderName; model: string } | null> {
  const config = await getAiConfig(userId);
  if (!config) return null;
  const text = await aiChatWithConfig(config, system, user, opts);
  return { text, provider: config.provider, model: config.model };
}
