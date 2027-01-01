import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { getCurrentUser } from "@/lib/auth";
import { LogoutButton } from "@/components/LogoutButton";

export const metadata: Metadata = {
  title: "FB Multi Account Automation Manager",
  description: "Dashboard otomatisasi Facebook multi-akun & multi-Page dengan Meta OAuth resmi.",
};

const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/accounts", label: "Akun Facebook" },
  { href: "/pages", label: "Facebook Page" },
  { href: "/posts", label: "Posting" },
  { href: "/posts/new", label: "Buat Posting" },
  { href: "/calendar", label: "Kalender" },
  { href: "/queue", label: "Antrean" },
  { href: "/comments", label: "Auto Komentar AI" },
  { href: "/instagram", label: "Instagram" },
  { href: "/threads", label: "Threads" },
  { href: "/ai-settings", label: "Pengaturan AI" },
  { href: "/activity", label: "Riwayat Aktivitas" },
];

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <html lang="id">
      <body>
        {user ? (
          <div className="mx-auto flex min-h-screen max-w-7xl flex-col md:flex-row">
            <aside className="w-full shrink-0 bg-slate-900 text-white md:min-h-screen md:w-64">
              <div className="p-5">
                <p className="text-lg font-bold leading-tight">FB Multi Account</p>
                <p className="text-sm text-slate-300">Automation Manager</p>
              </div>
              <nav className="flex flex-wrap gap-1 px-3 pb-3 md:flex-col">
                {NAV.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="rounded-lg px-3 py-2 text-sm text-slate-200 transition hover:bg-slate-800 hover:text-white"
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
              <div className="border-t border-slate-800 p-4 text-sm">
                <p className="font-medium">{user.name}</p>
                <p className="truncate text-slate-400">{user.email}</p>
                <LogoutButton />
              </div>
            </aside>
            <main className="min-w-0 flex-1 p-4 md:p-8">{children}</main>
          </div>
        ) : (
          <main className="mx-auto max-w-7xl p-4 md:p-8">{children}</main>
        )}
      </body>
    </html>
  );
}
