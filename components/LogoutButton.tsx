"use client";

import { useRouter } from "next/navigation";
import { apiFetch } from "./api";

export function LogoutButton() {
  const router = useRouter();
  return (
    <button
      className="mt-3 rounded-lg bg-slate-800 px-3 py-1.5 text-sm text-slate-200 transition hover:bg-slate-700"
      onClick={async () => {
        await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => null);
        router.push("/login");
        router.refresh();
      }}
    >
      Keluar
    </button>
  );
}
