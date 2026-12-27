"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const inputClass =
  "mt-1 w-full rounded-lg bg-white/10 px-3 py-2 outline-none ring-1 ring-white/15 focus:ring-white/30";
const buttonClass =
  "rounded-full bg-[#D4AF37] px-5 py-3 font-semibold text-black disabled:opacity-60";

export function LetterForm() {
  const router = useRouter();
  const [senderName, setSenderName] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (loading || submitted) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/private/letters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ senderName, recipientName, message }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        throw new Error(data.error || "Could not submit your letter");
      }
      setSubmitted(true);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Network error. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  if (submitted) {
    return (
      <p className="rounded-2xl border border-border bg-surface px-5 py-4 text-muted">
        Your letter is queued. A reply will arrive by email within 24 hours,
        and it will also appear here.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div>
        <label className="text-sm text-white/80">
          How should the reply address you?
        </label>
        <input
          className={inputClass}
          value={senderName}
          onChange={(event) => setSenderName(event.target.value)}
          maxLength={120}
          required
        />
      </div>
      <div>
        <label className="text-sm text-white/80">This message is for</label>
        <input
          className={inputClass}
          value={recipientName}
          onChange={(event) => setRecipientName(event.target.value)}
          maxLength={120}
          required
        />
      </div>
      <div>
        <label className="text-sm text-white/80">Your message</label>
        <p className="mt-1 text-xs text-white/60">
          Write in any language. Your message is sent to OpenAI to generate
          the reply.
        </p>
        <textarea
          className={`${inputClass} min-h-[190px]`}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={8000}
          required
        />
        <p className="mt-1 text-right text-xs text-white/50">
          {message.length}/8000
        </p>
      </div>
      <button type="submit" disabled={loading} className={buttonClass}>
        {loading ? "Sending..." : "Use one credit and send"}
      </button>
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
    </form>
  );
}

export function DeleteLetterButton({ requestId }: { requestId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onDelete() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/private/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        throw new Error(data.error || "Could not delete this letter");
      }
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete");
    } finally {
      setLoading(false);
    }
  }

  if (confirming) {
    return (
      <span className="inline-flex max-w-sm flex-col gap-2">
        <span className="text-sm text-muted">
          Delete this letter and reply? Download the PDF first if you want to
          keep it. The used credit will not be restored.
        </span>
        <span className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onDelete}
            disabled={loading}
            className="text-sm font-semibold text-red-300 underline underline-offset-4 disabled:opacity-60"
          >
            {loading ? "Deleting..." : "Yes, delete permanently"}
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            disabled={loading}
            className="text-sm text-muted underline underline-offset-4 disabled:opacity-60"
          >
            Cancel
          </button>
        </span>
        {error ? <span className="text-xs text-red-300">{error}</span> : null}
      </span>
    );
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        onClick={() => setConfirming(true)}
        disabled={loading}
        className="text-sm text-red-300 underline underline-offset-4 disabled:opacity-60"
      >
        Delete letter and reply
      </button>
      {error ? <span className="text-xs text-red-300">{error}</span> : null}
    </span>
  );
}

export function ProcessLetterButton({ requestId }: { requestId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onProcess() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/private/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        throw new Error(data.error || "Could not process this letter");
      }
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not process");
    } finally {
      setLoading(false);
    }
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        onClick={onProcess}
        disabled={loading}
        className="text-sm underline underline-offset-4 disabled:opacity-60"
      >
        {loading ? "Preparing reply..." : "Prepare reply now"}
      </button>
      {error ? <span className="text-xs text-red-300">{error}</span> : null}
    </span>
  );
}

export function EmailChangeForm({ currentEmail }: { currentEmail: string | null }) {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch("/api/private/email-change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        throw new Error(data.error || "Could not send confirmation");
      }
      setMessage(data.message);
      setEmail("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not send confirmation");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <p className="text-sm text-muted">
        Access and delivery email: {currentEmail || "not set"}
      </p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          type="email"
          className={inputClass}
          placeholder="New email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <button
          type="submit"
          disabled={loading}
          className="shrink-0 rounded-full border border-border px-5 py-2 text-sm font-semibold text-text disabled:opacity-60"
        >
          {loading ? "Sending..." : "Confirm new email"}
        </button>
      </div>
      <p className="text-xs text-muted">
        The new address must confirm before it replaces the current one.
      </p>
      {message ? <p className="text-sm text-muted">{message}</p> : null}
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
    </form>
  );
}

export function RecoveryForm() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      const response = await fetch("/api/access/recovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();
      setMessage(
        data.message ||
          "If a purchase uses that email, a fresh sign-in link is on its way."
      );
    } catch {
      setMessage(
        "If a purchase uses that email, a fresh sign-in link is on its way."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label className="text-sm text-white/80">Purchase email</label>
        <input
          type="email"
          className={inputClass}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </div>
      <button type="submit" disabled={loading} className={buttonClass}>
        {loading ? "Sending..." : "Email me a sign-in link"}
      </button>
      {message ? <p className="text-sm text-muted">{message}</p> : null}
    </form>
  );
}
