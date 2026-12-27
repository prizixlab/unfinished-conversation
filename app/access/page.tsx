import type { Metadata } from "next";
import Link from "next/link";
import { AccessConfirm } from "@/components/AccessConfirm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Open your private page — Verba Non Dicta",
  robots: { index: false, follow: false },
};

export default function AccessPage({
  searchParams,
}: {
  searchParams?: { token?: string; mode?: string };
}) {
  const token = searchParams?.token ?? "";
  const mode = searchParams?.mode === "email" ? "email" : "magic";
  return (
    <div className="mx-auto w-full max-w-2xl space-y-8">
      <div className="space-y-4">
        <p className="text-sm uppercase tracking-[0.28em] text-muted">
          Private page
        </p>
        <h1 className="font-[var(--font-lora)] text-4xl leading-tight">
          {mode === "email" ? "Confirm your new email." : "Welcome back."}
        </h1>
        <p className="text-muted">
          For your privacy, this one-time link opens only after you confirm
          here.
        </p>
      </div>
      <div className="rounded-3xl border border-border bg-surface px-6 py-6">
        <AccessConfirm token={token} mode={mode} />
      </div>
      <p className="text-sm text-muted">
        Link expired?{" "}
        <Link href="/recover" className="underline underline-offset-4 hover:text-text">
          Request a fresh sign-in link
        </Link>
        .
      </p>
    </div>
  );
}
