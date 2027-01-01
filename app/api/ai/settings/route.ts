import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { encryptToken } from "@/lib/crypto";
import { aiChatWithConfig, type AiConfig } from "@/lib/ai";
import { rateLimit, verifyCsrf } from "@/lib/security";
import { audit } from "@/lib/audit";

const saveSchema = z.object({
  provider: z.enum(["OPENAI", "ANTHROPIC", "GEMINI", "CUSTOM"]),
  model: z.string().trim().min(1).max(200),
  baseUrl: z.url().optional().nullable(),
  // Kosong = pertahankan API key yang sudah tersimpan.
  apiKey: z.string().trim().max(500).optional().nullable(),
});

const testSchema = saveSchema.extend({ apiKey: z.string().trim().max(500).optional().nullable() });

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  const settings = await prisma.aiSettings.findUnique({ where: { userId: user.id } });
  return NextResponse.json({
    settings: settings
      ? {
          provider: settings.provider,
          model: settings.model,
          baseUrl: settings.baseUrl,
          hasApiKey: !!settings.apiKeyEnc,
          updatedAt: settings.updatedAt,
        }
      : null,
    serverDefaultConfigured: !!process.env.OPENAI_API_KEY,
  });
}

export async function PUT(req: Request) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const limited = rateLimit(req, "ai-settings", 30, 60 * 1000);
  if (limited) return limited;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });

  const parsed = saveSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Pengaturan AI tidak valid" }, { status: 400 });
  const data = parsed.data;
  if (data.provider === "CUSTOM" && !data.baseUrl) {
    return NextResponse.json({ error: "Base URL wajib diisi untuk provider kustom" }, { status: 400 });
  }

  const existing = await prisma.aiSettings.findUnique({ where: { userId: user.id } });
  if (!data.apiKey && !existing?.apiKeyEnc) {
    return NextResponse.json({ error: "API key wajib diisi" }, { status: 400 });
  }

  const settings = await prisma.aiSettings.upsert({
    where: { userId: user.id },
    create: {
      userId: user.id,
      provider: data.provider,
      model: data.model,
      baseUrl: data.provider === "CUSTOM" ? data.baseUrl : null,
      apiKeyEnc: data.apiKey ? encryptToken(data.apiKey) : null,
    },
    update: {
      provider: data.provider,
      model: data.model,
      baseUrl: data.provider === "CUSTOM" ? data.baseUrl : null,
      ...(data.apiKey ? { apiKeyEnc: encryptToken(data.apiKey) } : {}),
    },
  });
  await audit({
    userId: user.id,
    action: "ai.settings_updated",
    entity: "AiSettings",
    entityId: settings.id,
    metadata: { provider: data.provider, model: data.model },
  });
  return NextResponse.json({
    settings: {
      provider: settings.provider,
      model: settings.model,
      baseUrl: settings.baseUrl,
      hasApiKey: !!settings.apiKeyEnc,
    },
  });
}

/** Tes koneksi provider AI dengan konfigurasi yang dikirim (atau yang tersimpan). */
export async function POST(req: Request) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const limited = rateLimit(req, "ai-test", 10, 60 * 1000);
  if (limited) return limited;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });

  const parsed = testSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Konfigurasi tidak valid" }, { status: 400 });
  const data = parsed.data;

  let apiKey = data.apiKey || "";
  if (!apiKey) {
    const { getAiConfig } = await import("@/lib/ai");
    const saved = await getAiConfig(user.id);
    if (saved) apiKey = saved.apiKey;
  }
  if (!apiKey) return NextResponse.json({ error: "API key wajib diisi untuk tes koneksi" }, { status: 400 });
  if (data.provider === "CUSTOM" && !data.baseUrl) {
    return NextResponse.json({ error: "Base URL wajib diisi untuk provider kustom" }, { status: 400 });
  }

  const config: AiConfig = {
    provider: data.provider,
    model: data.model,
    baseUrl: data.baseUrl ?? null,
    apiKey,
    source: "user",
  };
  try {
    const text = await aiChatWithConfig(config, "Kamu asisten singkat.", "Balas hanya kata: OK");
    return NextResponse.json({ ok: true, sample: text.slice(0, 100) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Tes koneksi gagal";
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}

export async function DELETE(req: Request) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });
  await prisma.aiSettings.deleteMany({ where: { userId: user.id } });
  await audit({ userId: user.id, action: "ai.settings_deleted", entity: "AiSettings" });
  return NextResponse.json({ ok: true });
}
