import { NextResponse } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { getCurrentUser } from "@/lib/auth";
import { randomToken } from "@/lib/crypto";
import { rateLimit, verifyCsrf } from "@/lib/security";

const MAX_BYTES = 50 * 1024 * 1024; // 50 MB
const ALLOWED: Record<string, { ext: string; type: "IMAGE" | "VIDEO" }> = {
  "image/jpeg": { ext: "jpg", type: "IMAGE" },
  "image/png": { ext: "png", type: "IMAGE" },
  "image/gif": { ext: "gif", type: "IMAGE" },
  "image/webp": { ext: "webp", type: "IMAGE" },
  "video/mp4": { ext: "mp4", type: "VIDEO" },
  "video/quicktime": { ext: "mov", type: "VIDEO" },
  "video/webm": { ext: "webm", type: "VIDEO" },
};

export async function POST(req: Request) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const limited = rateLimit(req, "upload", 30, 60 * 1000);
  if (limited) return limited;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Belum login" }, { status: 401 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "File tidak ditemukan" }, { status: 400 });
  const allowed = ALLOWED[file.type];
  if (!allowed) {
    return NextResponse.json({ error: `Tipe file tidak didukung: ${file.type || "tidak dikenal"}` }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File melebihi batas 50 MB" }, { status: 400 });
  }

  const dir = path.resolve(process.cwd(), process.env.UPLOAD_DIR || "./uploads");
  await mkdir(dir, { recursive: true });
  const filename = `${user.id}-${Date.now()}-${randomToken(8)}.${allowed.ext}`;
  await writeFile(path.join(dir, filename), Buffer.from(await file.arrayBuffer()));

  return NextResponse.json({ mediaPath: filename, mediaType: allowed.type, size: file.size });
}
