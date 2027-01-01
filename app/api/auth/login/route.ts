import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { createSession } from "@/lib/auth";
import { rateLimit, verifyCsrf } from "@/lib/security";
import { audit } from "@/lib/audit";

const schema = z.object({ email: z.email(), password: z.string().min(1).max(200) });

export async function POST(req: Request) {
  const limited = rateLimit(req, "auth-login", 20, 15 * 60 * 1000);
  if (limited) return limited;
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  const ok = user ? await bcrypt.compare(parsed.data.password, user.passwordHash) : false;
  if (!user || !ok) {
    return NextResponse.json({ error: "Email atau kata sandi salah" }, { status: 401 });
  }
  await createSession(user.id);
  await audit({ userId: user.id, action: "user.login" });
  return NextResponse.json({ user: { id: user.id, name: user.name, email: user.email } });
}
