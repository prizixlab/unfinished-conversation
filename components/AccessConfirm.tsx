"use client";

import { useState } from "react";

export function AccessConfirm({
  token,
  mode,
}: {
  token: string;
  mode: "magic" | "email";
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setLoading(true);
    setError(null);
    try {
      const endpoint =
        mode === "email" ? "/api/access/confirm-email" : "/api/access/magic";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        throw new Error(data.error || "This link expired or was already used");
      }
      window.location.href = data.redirect || "/private";
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "This link expired or was already used"
      );
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={confirm}
        disabled={loading || !token}
        className="rounded-full bg-[#D4AF37] px-6 py-3 font-semibold text-black disabled:opacity-60"
      >
        {loading
          ? "Opening..."
          : mode === "email"
            ? "Confirm this email"
            : "Open my private page"}
      </button>
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
    </div>
  );
}
