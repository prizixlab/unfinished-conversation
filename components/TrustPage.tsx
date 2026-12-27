import Link from "next/link";

export function supportEmail() {
  return process.env.FROM_EMAIL || "the email address on your receipt";
}

export function TrustPage({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-8">
      <header className="space-y-4">
        <p className="text-sm uppercase tracking-[0.28em] text-muted">{eyebrow}</p>
        <h1 className="font-[var(--font-lora)] text-4xl leading-tight">{title}</h1>
        <p className="text-sm text-muted">Last updated December 27, 2026.</p>
      </header>
      <div className="space-y-6 leading-relaxed text-muted">{children}</div>
      <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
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
      </nav>
    </div>
  );
}

export function TrustSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h2 className="text-xl font-semibold text-text">{title}</h2>
      {children}
    </section>
  );
}
