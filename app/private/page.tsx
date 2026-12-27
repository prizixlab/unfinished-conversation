import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  DeleteLetterButton,
  EmailChangeForm,
  LetterForm,
  ProcessLetterButton,
} from "@/components/PrivateControls";
import {
  getSessionPurchase,
  listPurchaseRequests,
} from "@/lib/purchases";
import { RESULT_VISIBLE_STATUSES } from "@/lib/submissions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Your private page — Verba Non Dicta",
  robots: { index: false, follow: false },
};

function statusLabel(status: string) {
  switch (status) {
    case "queued":
    case "generating_reply":
      return "Reply being prepared";
    case "reply_generated":
    case "sending_email":
      return "Reply ready";
    case "completed":
      return "Delivered";
    case "failed_generation":
    case "failed_email":
      return "We hit a problem; support can retry or refund this credit";
    case "deleted":
      return "Deleted";
    default:
      return status.replaceAll("_", " ");
  }
}

export default async function PrivatePage({
  searchParams,
}: {
  searchParams?: { payment?: string; email?: string };
}) {
  const purchase = await getSessionPurchase();
  if (!purchase) redirect("/recover");

  const requests = await listPurchaseRequests(purchase.id);
  const remaining = Math.max(0, purchase.credits_total - purchase.credits_used);
  const canWrite =
    remaining > 0 &&
    (purchase.status === "active" || purchase.status === "partially_refunded") &&
    Boolean(purchase.access_email);

  return (
    <div className="space-y-10">
      <header className="space-y-4">
        <p className="text-sm uppercase tracking-[0.28em] text-muted">
          Your private page
        </p>
        <h1 className="font-[var(--font-lora)] text-4xl leading-tight md:text-5xl">
          {remaining} {remaining === 1 ? "letter" : "letters"} remaining
        </h1>
        <p className="max-w-2xl text-muted">
          Credits do not expire. Replies arrive by email within 24 hours and
          remain here until you delete them.
        </p>
        {searchParams?.payment === "pending" || purchase.status === "pending_payment" ? (
          <p className="rounded-2xl border border-border bg-surface px-5 py-4 text-muted">
            Payment is still being confirmed. This page will unlock writing
            when Stripe confirms it.
          </p>
        ) : null}
        {purchase.status === "refunded" ? (
          <p className="rounded-2xl border border-border bg-surface px-5 py-4 text-muted">
            This purchase was refunded, so its credits can no longer be used.
          </p>
        ) : null}
        {purchase.status === "disputed" ? (
          <p className="rounded-2xl border border-border bg-surface px-5 py-4 text-muted">
            This purchase is under payment review.
          </p>
        ) : null}
        {searchParams?.email === "confirmed" ? (
          <p className="text-sm text-muted">Your access email is confirmed.</p>
        ) : null}
      </header>

      <section className="rounded-3xl border border-border bg-surface px-6 py-6">
        <h2 className="mb-5 text-2xl font-semibold">Write a letter</h2>
        {canWrite ? (
          <LetterForm />
        ) : remaining === 0 ? (
          <div className="space-y-4">
            <p className="text-muted">You have used all credits in this purchase.</p>
            <Link
              href="/start"
              className="inline-flex rounded-full border border-accent px-6 py-3 text-sm font-semibold uppercase tracking-[0.18em] text-accent"
            >
              Buy more letters
            </Link>
          </div>
        ) : !purchase.access_email ? (
          <p className="text-muted">
            Add and confirm an access email below before writing, so your
            reply and recovery link can reach you.
          </p>
        ) : (
          <p className="text-muted">Writing is not available for this purchase right now.</p>
        )}
      </section>

      <section className="space-y-5">
        <h2 className="text-2xl font-semibold">Previous letters</h2>
        {requests.length === 0 ? (
          <p className="text-muted">No letters yet.</p>
        ) : (
          requests.map((request) => (
            <article
              key={request.id}
              className="space-y-4 rounded-3xl border border-border bg-surface px-6 py-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">
                    {request.deleted_at
                      ? "Deleted letter"
                      : request.recipient_name
                        ? `For ${request.recipient_name}`
                        : "Letter"}
                  </p>
                  <p className="text-sm text-muted">
                    {new Date(request.created_at).toLocaleDateString("en-US")} ·{" "}
                    {statusLabel(request.status)}
                  </p>
                </div>
                {!request.deleted_at &&
                RESULT_VISIBLE_STATUSES.has(request.status) &&
                request.reply_text ? (
                  <a
                    href={`/api/private/pdf/${request.id}`}
                    className="text-sm underline underline-offset-4"
                  >
                    Download PDF
                  </a>
                ) : null}
              </div>

              {!request.deleted_at && request.message_text ? (
                <details>
                  <summary className="cursor-pointer text-sm text-muted">
                    Your letter
                  </summary>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-muted">
                    {request.message_text}
                  </p>
                </details>
              ) : null}

              {!request.deleted_at &&
              RESULT_VISIBLE_STATUSES.has(request.status) &&
              request.reply_text ? (
                <div className="whitespace-pre-wrap rounded-2xl border border-border px-5 py-5 text-sm leading-7">
                  {request.reply_text}
                </div>
              ) : null}

              {!request.deleted_at &&
              ["queued", "reply_generated", "failed_generation", "failed_email"].includes(
                request.status
              ) ? (
                <ProcessLetterButton requestId={request.id} />
              ) : null}

              {!request.deleted_at ? (
                <DeleteLetterButton requestId={request.id} />
              ) : (
                <p className="text-sm text-muted">
                  Letter and reply content deleted. The used credit remains used.
                </p>
              )}
            </article>
          ))
        )}
      </section>

      <section className="space-y-4 rounded-3xl border border-border bg-surface px-6 py-6">
        <h2 className="text-2xl font-semibold">Access email</h2>
        <EmailChangeForm currentEmail={purchase.access_email} />
        <form action="/api/access/logout" method="post">
          <button type="submit" className="text-sm text-muted underline underline-offset-4">
            Sign out of this private page
          </button>
        </form>
      </section>
    </div>
  );
}
