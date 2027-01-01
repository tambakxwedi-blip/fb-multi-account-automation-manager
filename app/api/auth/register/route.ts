import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { createSession } from "@/lib/auth";
import { rateLimit, verifyCsrf } from "@/lib/security";
import { audit } from "@/lib/audit";

const schema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.email().max(255),
  password: z.string().min(8).max(200),
});

export async function POST(req: Request) {
  const limited = rateLimit(req, "auth-register", 10, 15 * 60 * 1000);
  if (limited) return limited;
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Data tidak valid. Kata sandi minimal 8 karakter." }, { status: 400 });
  }
  const email = parsed.data.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return NextResponse.json({ error: "Email sudah terdaftar" }, { status: 409 });

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const user = await prisma.user.create({
    data: { name: parsed.data.name, email, passwordHash },
    select: { id: true, name: true, email: true },
  });
  await createSession(user.id);
  await audit({ userId: user.id, action: "user.registered" });
  return NextResponse.json({ user }, { status: 201 });
}
