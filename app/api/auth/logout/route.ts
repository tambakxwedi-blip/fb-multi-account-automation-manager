import { NextResponse } from "next/server";
import { destroySession, getCurrentUser } from "@/lib/auth";
import { verifyCsrf } from "@/lib/security";
import { audit } from "@/lib/audit";

export async function POST(req: Request) {
  const csrf = verifyCsrf(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  await destroySession();
  if (user) await audit({ userId: user.id, action: "user.logout" });
  return NextResponse.json({ ok: true });
}
