import { NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import {
  createPurchaseSession,
  ensurePurchaseFromStripeSession,
  siteUrl,
} from "@/lib/purchases";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const sessionId = new URL(req.url).searchParams.get("session_id")?.trim();
  if (!sessionId) {
    return NextResponse.redirect(`${siteUrl()}/start?payment=missing`);
  }

  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const purchase = await ensurePurchaseFromStripeSession(session);
    if (!purchase) {
      return NextResponse.redirect(`${siteUrl()}/start?payment=invalid`);
    }

    const createdMs = Date.parse(purchase.created_at);
    if (!Number.isFinite(createdMs) || Date.now() - createdMs > 24 * 60 * 60 * 1000) {
      return NextResponse.redirect(`${siteUrl()}/recover?link=expired`);
    }
    await createPurchaseSession(purchase.id);
    const suffix = purchase.status === "active" ? "" : "?payment=pending";
    return NextResponse.redirect(`${siteUrl()}/private${suffix}`);
  } catch (error) {
    console.error("Purchase success verification failed", {
      message: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.redirect(`${siteUrl()}/recover?payment=check-email`);
  }
}
