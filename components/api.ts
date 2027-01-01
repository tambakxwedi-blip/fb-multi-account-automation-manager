"use client";

/** Fetch helper klien: otomatis menambahkan header CSRF untuk mutasi. */
export async function apiFetch(path: string, init: RequestInit = {}) {
  const csrf = document.cookie.match(/(?:^|;\s*)csrf_token=([^;]+)/)?.[1] ?? "";
  const headers = new Headers(init.headers);
  if (init.method && init.method !== "GET") headers.set("x-csrf-token", decodeURIComponent(csrf));
  if (init.body && typeof init.body === "string") headers.set("content-type", "application/json");
  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Permintaan gagal (${res.status})`);
  return data;
}
