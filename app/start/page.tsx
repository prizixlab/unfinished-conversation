import Link from "next/link";
import { CheckoutButton } from "@/components/CheckoutButton";

export default function StartPage({
  searchParams,
}: {
  searchParams?: { canceled?: string };
}) {
  return (
    <div className="space-y-10">
      <div className="space-y-5">
        <p className="text-sm uppercase tracking-[0.28em] text-muted">Begin</p>
        <h1 className="font-[var(--font-lora)] text-4xl leading-tight md:text-5xl">
          Write when you are ready.
        </h1>
        <ol className="space-y-2 text-muted">
          <li>1. Choose one letter or three letters.</li>
          <li>2. Write privately, in any language, from your private page.</li>
          <li>3. A reply arrives by email link within 24 hours.</li>
        </ol>
        {searchParams?.canceled ? (
          <p className="text-sm text-muted">
            Checkout was canceled. No payment was taken.
          </p>
        ) : null}
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <section className="rounded-3xl border border-border bg-surface px-6 py-6">
          <p className="text-sm uppercase tracking-[0.28em] text-muted">
            One letter
          </p>
          <p className="mt-2 text-4xl font-semibold text-text">$9</p>
          <p className="mb-6 mt-3 text-sm leading-relaxed text-muted">
            One private message, one AI-generated reply, and a PDF. The credit
            does not expire.
          </p>
          <CheckoutButton packageCode="single" label="Buy one letter" />
        </section>

        <section className="rounded-3xl border border-accent bg-surface px-6 py-6">
          <p className="text-sm uppercase tracking-[0.28em] text-muted">
            Three letters
          </p>
          <p className="mt-2 text-4xl font-semibold text-text">$19</p>
          <p className="mb-6 mt-3 text-sm leading-relaxed text-muted">
            Three private messages and replies, used whenever you are ready.
            Credits do not expire.
          </p>
          <CheckoutButton packageCode="bundle" label="Buy three letters" />
        </section>
      </div>

      <div className="max-w-3xl space-y-3 text-sm leading-relaxed text-muted">
        <p>
          After payment, your private page shows your remaining credits and
          previous replies. Return later with a fresh email sign-in link; no
          password or account is needed.
        </p>
        <p>
          Your message is sent to OpenAI to generate the reply. Letters and
          replies are kept until you delete them. Unused credits are
          refundable within 30 days; a used letter is final except for
          technical failure or a clearly broken reply.
        </p>
        <p className="flex flex-wrap gap-x-5 gap-y-2">
          <Link href="/privacy" className="underline underline-offset-4 hover:text-text">
            Privacy
          </Link>
          <Link href="/terms" className="underline underline-offset-4 hover:text-text">
            Terms
          </Link>
          <Link href="/refund" className="underline underline-offset-4 hover:text-text">
            Refunds
          </Link>
          <Link href="/recover" className="underline underline-offset-4 hover:text-text">
            Recover access
          </Link>
        </p>
      </div>
    </div>
  );
}
