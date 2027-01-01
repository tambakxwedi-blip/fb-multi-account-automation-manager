import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AiSettingsForm } from "@/components/AiSettingsForm";

export const dynamic = "force-dynamic";

export default async function AiSettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const settings = await prisma.aiSettings.findUnique({ where: { userId: user.id } });
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Pengaturan AI</h1>
        <p className="max-w-2xl text-sm text-slate-500">
          Hubungkan provider AI pilihan Anda — OpenAI, Anthropic (Claude), Google Gemini, atau endpoint
          OpenAI-compatible kustom (OpenRouter, Groq, DeepSeek, Ollama lokal, dll). Provider aktif ini dipakai
          untuk <strong>semua</strong> fitur AI: caption, hashtag, dan auto-komentar. Tanpa provider,
          aplikasi memakai generator template lokal yang dilabeli bukan AI.
        </p>
      </div>
      <AiSettingsForm
        initial={
          settings
            ? {
                provider: settings.provider,
                model: settings.model,
                baseUrl: settings.baseUrl,
                hasApiKey: !!settings.apiKeyEnc,
              }
            : null
        }
        serverDefaultConfigured={!!process.env.OPENAI_API_KEY}
      />
    </div>
  );
}
