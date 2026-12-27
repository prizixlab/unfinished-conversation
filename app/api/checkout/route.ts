import { NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { PACKAGES, PRODUCT_CODE, isPackageCode } from "@/lib/packages";
import { siteUrl } from "@/lib/purchases";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const packageCode = (body as { package?: unknown })?.package;
  if (!isPackageCode(packageCode)) {
    return NextResponse.json({ error: "Choose a package" }, { status: 400 });
  }

  const definition = PACKAGES[packageCode];

  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_creation: "always",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: definition.currency,
            unit_amount: definition.amountTotal,
            product_data: {
              name: `Verba Non Dicta — ${definition.name}`,
              description:
                definition.credits === 1
                  ? "One private letter and reply. Credit does not expire."
                  : "Three private letters and replies. Credits do not expire.",
            },
          },
        },
      ],
      success_url: `${siteUrl()}/purchase/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${siteUrl()}/start?canceled=1`,
      metadata: {
        product: PRODUCT_CODE,
        package: definition.code,
        credits: String(definition.credits),
      },
      payment_intent_data: {
        metadata: {
          product: PRODUCT_CODE,
          package: definition.code,
          credits: String(definition.credits),
        },
      },
    });

    if (!session.url) throw new Error("Stripe did not return a checkout URL");
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("Checkout creation failed", {
      package: packageCode,
      message: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json(
      { error: "We could not start checkout. Please try again." },
      { status: 502 }
    );
  }
}
