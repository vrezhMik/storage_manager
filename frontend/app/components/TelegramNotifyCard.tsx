"use client";

import { useCallback, useEffect, useState } from "react";
import { API_BASE, authFetch } from "../lib/auth";

type Status = { available?: boolean; connected?: boolean };

// Home page card: connects the user's Telegram to the terminal bot (reminders
// when the terminal has not been used). Hidden until the bot is set up.
export default function TelegramNotifyCard() {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    authFetch<Status>(`${API_BASE}/telegram/status`)
      .then((res) => setStatus(res ?? null))
      .catch(() => setStatus(null));
  }, []);

  useEffect(() => {
    load();
    // Coming back from Telegram after pressing Start shows the new state.
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);

  if (!status?.available) return null;

  const connect = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const { url } = await authFetch<{ url: string }>(`${API_BASE}/telegram/link`, { method: "POST" });
      const opened = window.open(url, "_blank", "noopener");
      if (!opened) window.location.href = url;
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      await authFetch(`${API_BASE}/telegram/link`, { method: "DELETE" });
      setStatus({ ...status, connected: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border bg-card text-card-foreground shadow p-4 flex flex-wrap items-center justify-between gap-3">
      <div className="text-sm">
        <div className="font-medium text-foreground">Telegram ծանուցումներ</div>
        <div className="text-muted-foreground">
          {status.connected
            ? "✅ Միացված է"
            : "Միացրեք, որ հիշեցումները գան Flexit Terminal բոտից"}
        </div>
      </div>
      {status.connected ? (
        <button
          type="button"
          onClick={disconnect}
          disabled={busy}
          className="rounded-md border border-input px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50"
        >
          Անջատել
        </button>
      ) : (
        <button
          type="button"
          onClick={connect}
          disabled={busy}
          className="rounded-md bg-[#229ED9] px-3 py-1.5 text-sm font-medium text-white shadow hover:bg-[#1c8cc2] disabled:opacity-50"
        >
          {busy ? "..." : failed ? "Սխալ, կրկնել" : "Միացնել Telegram ծանուցումները"}
        </button>
      )}
    </div>
  );
}
