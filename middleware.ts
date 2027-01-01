import { NextResponse, type NextRequest } from "next/server";

/** Pastikan cookie CSRF (double-submit) selalu tersedia untuk form/API mutasi. */
export function middleware(req: NextRequest) {
  const res = NextResponse.next();
  if (!req.cookies.get("csrf_token")) {
    const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
    res.cookies.set("csrf_token", token, {
      httpOnly: false, // dibaca JS klien untuk header x-csrf-token
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
