"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "./api";

export function PageToggle({ pageId, isEnabled }: { pageId: string; isEnabled: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn-secondary"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await apiFetch(`/api/pages/${pageId}`, {
            method: "PATCH",
            body: JSON.stringify({ isEnabled: !isEnabled }),
          });
          router.refresh();
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "…" : isEnabled ? "Nonaktifkan" : "Aktifkan"}
    </button>
  );
}
