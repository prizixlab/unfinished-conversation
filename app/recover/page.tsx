import type { Metadata } from "next";
import Link from "next/link";
import { RecoveryForm } from "@/components/PrivateControls";

export const metadata: Metadata = {
  title: "Recover access — Verba Non Dicta",
  robots: { index: false, follow: false },
};

export default function RecoverPage({
  searchParams,
}: {
  searchParams?: { link?: string; payment?: string };
}) {
  return (
    <div className="mx-auto w-full max-w-2xl space-y-8">
      <div className="space-y-4">
        <p className="text-sm uppercase tracking-[0.28em] text-muted">
          Private page
        </p>
        <h1 className="font-[var(--font-lora)] text-4xl leading-tight">
          Get a fresh sign-in link.
        </h1>
        <p className="text-muted">
          Enter the email used for your purchase. We will email a one-time
          link to your private page and remaining credits.
        </p>
        {searchParams?.link ? (
          <p className="text-sm text-muted">
            That link expired or was already used. Request a fresh one below.
          </p>
        ) : null}
      </div>
      <div className="rounded-3xl border border-border bg-surface px-6 py-6">
        <RecoveryForm />
      </div>
      <p className="text-sm text-muted">
        No purchase yet?{" "}
        <Link href="/start" className="underline underline-offset-4 hover:text-text">
          Choose one or three letters
        </Link>
        .
      </p>
    </div>
  );
}
