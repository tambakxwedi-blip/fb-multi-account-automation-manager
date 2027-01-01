import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { rateLimit, verifyCsrf } from "@/lib/security";
import { aiChat, AI_PROVIDER_LABEL } from "@/lib/ai";

const schema = z.object({
  topic: z.string().trim().min(1).max(500),
  tone: z.enum(["santai", "profesional", "promosi", "inspiratif"]).default("santai"),
  language: z.string().trim().min(2).max(10).default("id"),
  platform: z.enum(["FACEBOOK", "INSTAGRAM", "THREADS"]).default("FACEBOOK"),
});

function templateCaption(topic: string, tone: string) {
  const clean = topic.replace(/\s+/g, " ").trim();
  const words = clean
    .toLowerCase()
    .replace(/[^a-z0-9\s]/gi, "")
    .split(" ")
    .filter((w) => w.length > 3)
    .slice(0, 5);
  const hashtags = [...new Set(words.map((w) => `#${w}`))].join(" ");
  const openers: Record<string, string> = {
    santai: `Halo semuanya! 👋 Hari ini kita bahas ${clean}.`,
    profesional: `Informasi terbaru: ${clean}.`,
    promosi: `Jangan sampai ketinggalan! 🔥 ${clean} — penawaran terbatas, buruan cek sekarang!`,
    inspiratif: `Setiap langkah kecil berarti. ✨ ${clean} adalah awal dari perubahan besar.`,
  };
  const caption = `${openers[tone] ?? openers.santai}\n\nBagaimana pendapat kalian? Tulis di kolom komentar ya! 👇\n\n${hashtags} #konten`.trim();
  return { caption, hashtags: `${hashtags} #konten`.trim() };
}

/**
 * Buat caption + hashtag memakai provider AI aktif pengguna
 * (OpenAI/Anthropic/Gemini/OpenAI-compatible, lihat lib/ai.ts).
 * Bila belum ada provider: generator template lokal, dilabeli jujur bukan AI.
 */
export async function POST(req: Request) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const limited = rateLimit(req, "ai-caption", 30, 60 * 1000);
  if (limited) return limited;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Topik wajib diisi" }, { status: 400 });
  const { topic, tone, language, platform } = parsed.data;
  const platformLabel =
    platform === "INSTAGRAM" ? "Instagram" : platform === "THREADS" ? "Threads" : "Facebook";

  try {
    const ai = await aiChat(
      user.id,
      `Kamu copywriter media sosial. Buat caption ${platformLabel} yang menarik dalam bahasa yang diminta, ` +
        "sertakan ajakan berkomentar, lalu baris terakhir berisi 5-8 hashtag relevan. " +
        'Balas HANYA JSON valid: {"caption": string, "hashtags": string}.',
      `Topik: ${topic}\nGaya: ${tone}\nBahasa: ${language}`,
      { json: true },
    );
    if (ai) {
      const result = JSON.parse(ai.text) as { caption?: string; hashtags?: string };
      if (result.caption) {
        return NextResponse.json({
          caption: result.caption,
          hashtags: result.hashtags ?? "",
          source: ai.provider.toLowerCase(),
          note: `Dibuat dengan AI (${AI_PROVIDER_LABEL[ai.provider]} · ${ai.model}).`,
        });
      }
      throw new Error("Respons AI kosong");
    }
  } catch {
    const fallback = templateCaption(topic, tone);
    return NextResponse.json({
      ...fallback,
      source: "template",
      note: "AI tidak terjangkau, memakai generator template lokal.",
    });
  }

  const fallback = templateCaption(topic, tone);
  return NextResponse.json({
    ...fallback,
    source: "template",
    note: "Generator template lokal (provider AI belum dikonfigurasi di Pengaturan AI, ini bukan AI).",
  });
}
