import { NextResponse } from "next/server";
import Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { supabaseAdmin } from "@/lib/supabase";
import { sendIntakeLinkEmail } from "@/lib/intakeLinkEmail";
import {
  ensurePurchaseFromStripeSession,
  getPurchaseByPaymentIntentId,
  getPurchaseByStripeSessionId,
  revokePurchaseTokens,
  sendPurchaseAccessEmail,
  updatePurchase,
  type PurchaseRow,
} from "@/lib/purchases";
import {
  getSubmissionByStripeSessionId,
  upsertPaidSubmissionFromStripeSession,
} from "@/lib/submissions";

export const dynamic = "force-dynamic";

async function claimEvent(event: Stripe.Event) {
  const { data, error } = await supabaseAdmin.rpc("claim_stripe_event", {
    p_event_id: event.id,
    p_event_type: event.type,
    p_livemode: event.livemode,
  });
  if (error) throw error;
  return Boolean(data);
}

async function finishEvent(eventId: string, error?: unknown) {
  const { error: updateError } = await supabaseAdmin
    .from("stripe_events")
    .update(
      error
        ? {
            status: "failed",
            last_error:
              error instanceof Error ? error.message.slice(0, 500) : "Unknown error",
          }
        : {
            status: "processed",
            processed_at: new Date().toISOString(),
            last_error: null,
          }
    )
    .eq("id", eventId);
  if (updateError) {
    console.error("Could not update Stripe event ledger", {
      message: updateError.message,
    });
  }
}

function isCreditSession(session: Stripe.Checkout.Session) {
  return Boolean(session.metadata?.package);
}

async function handlePaidSession(session: Stripe.Checkout.Session) {
  if (isCreditSession(session)) {
    const purchase = await ensurePurchaseFromStripeSession(session, {
      requirePaid: true,
    });
    if (!purchase) {
      console.error("Rejected paid Stripe session that failed package validation", {
        sessionId: session.id,
      });
      return;
    }
    await sendPurchaseAccessEmail(purchase);
    return;
  }

  // Legacy one-payment flow, preserved for sessions created before credits.
  if (session.metadata?.product !== "verba-non-dicta") return;
  const submission = await upsertPaidSubmissionFromStripeSession(session);
  await sendIntakeLinkEmail(submission);
}

async function handleRefund(charge: Stripe.Charge) {
  const paymentIntentId =
    typeof charge.payment_intent === "string"
      ? charge.payment_intent
      : charge.payment_intent?.id;
  if (!paymentIntentId) return;

  const purchase = await getPurchaseByPaymentIntentId(paymentIntentId);
  if (!purchase) return;

  const refundedAmount = charge.amount_refunded ?? 0;
  const amountTotal = purchase.amount_total ?? charge.amount ?? 0;
  const fullyRefunded = amountTotal > 0 && refundedAmount >= amountTotal;

  let creditsTotal = purchase.credits_total;
  if (!fullyRefunded && amountTotal > 0 && purchase.credits_total > 1) {
    const refundedCredits = Math.round(
      (refundedAmount / amountTotal) * purchase.credits_total
    );
    creditsTotal = Math.max(
      purchase.credits_used,
      purchase.credits_total - refundedCredits
    );
  }

  await updatePurchase(purchase.id, {
    status: fullyRefunded ? "refunded" : "partially_refunded",
    refunded_amount: refundedAmount,
    refunded_at: new Date().toISOString(),
    credits_total: creditsTotal,
  });

  if (fullyRefunded) {
    await revokePurchaseTokens(purchase.id);
  }
}

async function handleDispute(
  dispute: Stripe.Dispute,
  phase: "created" | "closed"
) {
  const paymentIntentId =
    typeof dispute.payment_intent === "string"
      ? dispute.payment_intent
      : dispute.payment_intent?.id;
  if (!paymentIntentId) return;

  const purchase: PurchaseRow | null =
    await getPurchaseByPaymentIntentId(paymentIntentId);
  if (!purchase) return;

  if (phase === "created") {
    await updatePurchase(purchase.id, {
      status: "disputed",
      dispute_status: dispute.status,
      disputed_at: new Date().toISOString(),
    });
    await revokePurchaseTokens(purchase.id);
    return;
  }

  const lost = dispute.status === "lost";
  await updatePurchase(purchase.id, {
    status: lost
      ? "refunded"
      : purchase.refunded_amount > 0
        ? "partially_refunded"
        : "active",
    dispute_status: dispute.status,
    refunded_at: lost ? new Date().toISOString() : purchase.refunded_at,
  });
  if (lost) await revokePurchaseTokens(purchase.id);
}

export async function POST(req: Request) {
  const signature = req.headers.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!signature || !webhookSecret) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const payload = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(payload, signature, webhookSecret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  let claimed = false;
  try {
    claimed = await claimEvent(event);
    if (!claimed) {
      return NextResponse.json({ received: true, duplicate: true });
    }

    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.payment_status === "paid") {
          await handlePaidSession(session);
        } else if (isCreditSession(session)) {
          await ensurePurchaseFromStripeSession(session);
        }
        break;
      }
      case "checkout.session.async_payment_failed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (isCreditSession(session)) {
          const purchase =
            (await ensurePurchaseFromStripeSession(session)) ??
            (await getPurchaseByStripeSessionId(session.id));
          if (purchase && purchase.status === "pending_payment") {
            await updatePurchase(purchase.id, { status: "payment_failed" });
            await revokePurchaseTokens(purchase.id);
          }
        }
        break;
      }
      case "checkout.session.expired": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (isCreditSession(session)) {
          const purchase = await getPurchaseByStripeSessionId(session.id);
          if (purchase && purchase.status === "pending_payment") {
            await updatePurchase(purchase.id, { status: "expired" });
            await revokePurchaseTokens(purchase.id);
          }
        } else {
          const submission = await getSubmissionByStripeSessionId(session.id);
          if (submission?.status === "paid" && !submission.is_consumed) {
            // Legacy sessions had a 24-hour intake promise. New credits do
            // not expire, so this branch is legacy-only.
            const { expireSubmission } = await import("@/lib/submissions");
            await expireSubmission(submission, "stripe_webhook");
          }
        }
        break;
      }
      case "charge.refunded": {
        await handleRefund(event.data.object as Stripe.Charge);
        break;
      }
      case "charge.dispute.created": {
        await handleDispute(event.data.object as Stripe.Dispute, "created");
        break;
      }
      case "charge.dispute.closed": {
        await handleDispute(event.data.object as Stripe.Dispute, "closed");
        break;
      }
      default:
        break;
    }

    await finishEvent(event.id);
    return NextResponse.json({ received: true });
  } catch (error) {
    if (claimed) await finishEvent(event.id, error);
    console.error("Stripe webhook processing failed", {
      eventType: event.type,
      message: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
