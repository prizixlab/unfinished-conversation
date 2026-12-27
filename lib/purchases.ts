import { cookies } from "next/headers";
import Stripe from "stripe";
import { resend } from "@/lib/resend";
import { supabaseAdmin } from "@/lib/supabase";
import {
  expectedLivemodeFromStripeKey,
  validatePackageSession,
} from "@/lib/packages";
import { createBearerToken, hashBearerToken } from "@/lib/tokens";
import {
  isValidEmail,
  normalizeEmail,
  type SubmissionRow,
} from "@/lib/submissions";

export const SESSION_COOKIE = "vnd_purchase_session";
const SESSION_DAYS = 30;
const MAGIC_LINK_MINUTES = 60;
const DELIVERY_LINK_DAYS = 7;
const EMAIL_CHANGE_MINUTES = 60;

export type PurchaseStatus =
  | "pending_payment"
  | "active"
  | "payment_failed"
  | "expired"
  | "partially_refunded"
  | "refunded"
  | "disputed";

export type PurchaseRow = {
  id: string;
  stripe_session_id: string;
  stripe_payment_intent_id: string | null;
  stripe_customer_id: string | null;
  package_code: "single" | "bundle" | "legacy";
  credits_total: number;
  credits_used: number;
  amount_total: number | null;
  currency: string;
  livemode: boolean;
  payer_email: string | null;
  access_email: string | null;
  status: PurchaseStatus;
  refunded_amount: number;
  dispute_status: string | null;
  paid_at: string | null;
  refunded_at: string | null;
  disputed_at: string | null;
  created_at: string;
  updated_at: string;
};

type AccessTokenRow = {
  id: string;
  purchase_id: string;
  purpose: "magic_link" | "session" | "email_change" | "delivery_link";
  token_hash: string;
  target_email: string | null;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

export function siteUrl() {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(
    /\/$/,
    ""
  );
}

function stripeId(value: string | { id: string } | null | undefined) {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

export async function getPurchaseById(id: string) {
  const { data, error } = await supabaseAdmin
    .from("purchases")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return (data as PurchaseRow | null) ?? null;
}

export async function getPurchaseByStripeSessionId(sessionId: string) {
  const { data, error } = await supabaseAdmin
    .from("purchases")
    .select("*")
    .eq("stripe_session_id", sessionId)
    .maybeSingle();
  if (error) throw error;
  return (data as PurchaseRow | null) ?? null;
}

export async function getPurchaseByPaymentIntentId(paymentIntentId: string) {
  const { data, error } = await supabaseAdmin
    .from("purchases")
    .select("*")
    .eq("stripe_payment_intent_id", paymentIntentId)
    .maybeSingle();
  if (error) throw error;
  return (data as PurchaseRow | null) ?? null;
}

/**
 * Creates or refreshes a purchase from a strictly validated Checkout
 * Session. Returns null for wrong-product/tampered sessions.
 */
export async function ensurePurchaseFromStripeSession(
  session: Stripe.Checkout.Session,
  options: { requirePaid?: boolean } = {}
) {
  const validated = validatePackageSession(session, {
    requirePaid: options.requirePaid,
    expectedLivemode: expectedLivemodeFromStripeKey(
      process.env.STRIPE_SECRET_KEY
    ),
  });
  if (!validated) return null;

  const payerEmail = normalizeEmail(session.customer_details?.email ?? "") || null;
  const paid = session.payment_status === "paid";
  const existing = await getPurchaseByStripeSessionId(session.id);

  const values = {
    stripe_session_id: session.id,
    stripe_payment_intent_id: stripeId(session.payment_intent),
    stripe_customer_id: stripeId(session.customer),
    package_code: validated.packageCode,
    credits_total:
      existing && existing.refunded_amount > 0
        ? existing.credits_total
        : validated.credits,
    amount_total: validated.amountTotal,
    currency: validated.currency,
    livemode: Boolean(session.livemode),
    payer_email: payerEmail,
    // Never overwrite a confirmed access-email change on webhook replay.
    access_email: existing?.access_email ?? payerEmail,
    status: paid
      ? existing?.status === "refunded" ||
        existing?.status === "disputed" ||
        existing?.status === "partially_refunded"
        ? existing.status
        : "active"
      : existing?.status ?? "pending_payment",
    paid_at: paid ? existing?.paid_at ?? new Date().toISOString() : existing?.paid_at ?? null,
  };

  const { data, error } = await supabaseAdmin
    .from("purchases")
    .upsert(values, { onConflict: "stripe_session_id" })
    .select("*")
    .single();
  if (error) throw error;
  return data as PurchaseRow;
}

export async function updatePurchase(
  id: string,
  values: Partial<PurchaseRow>
) {
  const { data, error } = await supabaseAdmin
    .from("purchases")
    .update(values)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data as PurchaseRow;
}

async function createAccessToken(input: {
  purchaseId: string;
  purpose: AccessTokenRow["purpose"];
  expiresAt: Date;
  targetEmail?: string | null;
}) {
  const token = createBearerToken();
  const { error } = await supabaseAdmin.from("access_tokens").insert({
    purchase_id: input.purchaseId,
    purpose: input.purpose,
    token_hash: hashBearerToken(token),
    target_email: input.targetEmail ?? null,
    expires_at: input.expiresAt.toISOString(),
  });
  if (error) throw error;
  return token;
}

export async function createMagicLink(purchaseId: string) {
  const token = await createAccessToken({
    purchaseId,
    purpose: "magic_link",
    expiresAt: new Date(Date.now() + MAGIC_LINK_MINUTES * 60 * 1000),
  });
  return `${siteUrl()}/api/access/magic?token=${encodeURIComponent(token)}`;
}

export async function createDeliveryLink(purchaseId: string) {
  const token = await createAccessToken({
    purchaseId,
    purpose: "delivery_link",
    expiresAt: new Date(Date.now() + DELIVERY_LINK_DAYS * 24 * 60 * 60 * 1000),
  });
  return `${siteUrl()}/api/access/magic?token=${encodeURIComponent(token)}`;
}

export async function revokePurchaseTokens(
  purchaseId: string,
  purposes?: AccessTokenRow["purpose"][]
) {
  let query = supabaseAdmin
    .from("access_tokens")
    .update({ revoked_at: new Date().toISOString() })
    .eq("purchase_id", purchaseId)
    .is("revoked_at", null);
  if (purposes?.length) query = query.in("purpose", purposes);
  const { error } = await query;
  if (error) throw error;
}

export async function createPurchaseSession(purchaseId: string) {
  const token = await createAccessToken({
    purchaseId,
    purpose: "session",
    expiresAt: new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000),
  });

  cookies().set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  return token;
}

export function clearPurchaseSessionCookie() {
  cookies().set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

async function findToken(token: string, purposes: AccessTokenRow["purpose"][]) {
  if (!token || token.length > 200) return null;
  const { data, error } = await supabaseAdmin
    .from("access_tokens")
    .select("*")
    .eq("token_hash", hashBearerToken(token))
    .in("purpose", purposes)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw error;
  return (data as AccessTokenRow | null) ?? null;
}

export async function getSessionPurchase() {
  const token = cookies().get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const tokenRow = await findToken(token, ["session"]);
  if (!tokenRow) return null;

  await supabaseAdmin
    .from("access_tokens")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", tokenRow.id);

  return getPurchaseById(tokenRow.purchase_id);
}

export async function consumeMagicToken(token: string) {
  const tokenRow = await findToken(token, ["magic_link", "delivery_link"]);
  if (!tokenRow || tokenRow.used_at) return null;

  const { data, error } = await supabaseAdmin
    .from("access_tokens")
    .update({ used_at: new Date().toISOString() })
    .eq("id", tokenRow.id)
    .is("used_at", null)
    .is("revoked_at", null)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const purchase = await getPurchaseById(tokenRow.purchase_id);
  if (!purchase || purchase.status === "refunded" || purchase.status === "disputed") {
    return null;
  }
  return purchase;
}

export async function requestEmailChange(purchase: PurchaseRow, rawEmail: string) {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) throw new Error("Invalid email address");
  if (email === purchase.access_email) return { sent: false, email };

  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count, error: countError } = await supabaseAdmin
    .from("access_tokens")
    .select("id", { count: "exact", head: true })
    .eq("purchase_id", purchase.id)
    .eq("purpose", "email_change")
    .gte("created_at", since);
  if (countError) throw countError;
  if ((count ?? 0) >= 3) throw new Error("Too many confirmation emails");

  const token = await createAccessToken({
    purchaseId: purchase.id,
    purpose: "email_change",
    targetEmail: email,
    expiresAt: new Date(Date.now() + EMAIL_CHANGE_MINUTES * 60 * 1000),
  });
  const url = `${siteUrl()}/api/access/confirm-email?token=${encodeURIComponent(token)}`;
  await sendEmail({
    to: email,
    subject: "Confirm your Verba Non Dicta email",
    text: `Confirm this email for your private Verba Non Dicta page:\n\n${url}\n\nThis link expires in one hour and can be used once. If you did not request this, ignore this email.\n\n— Verba Non Dicta`,
  });
  return { sent: true, email };
}

export async function confirmEmailChange(token: string) {
  const tokenRow = await findToken(token, ["email_change"]);
  if (!tokenRow || tokenRow.used_at || !tokenRow.target_email) return null;

  const { data, error } = await supabaseAdmin
    .from("access_tokens")
    .update({ used_at: new Date().toISOString() })
    .eq("id", tokenRow.id)
    .is("used_at", null)
    .is("revoked_at", null)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const purchase = await updatePurchase(tokenRow.purchase_id, {
    access_email: tokenRow.target_email,
  });
  // Old sessions and links must not survive an access-email change.
  await revokePurchaseTokens(purchase.id);
  return purchase;
}

async function sendEmail(input: { to: string; subject: string; text: string }) {
  const fromEmail = process.env.FROM_EMAIL ?? "";
  if (!fromEmail) throw new Error("FROM_EMAIL is not configured");
  const response = await resend.emails.send({
    from: `Verba Non Dicta <${fromEmail}>`,
    to: input.to,
    subject: input.subject,
    text: input.text,
  });
  if ("error" in response && response.error) {
    throw new Error(
      typeof response.error.message === "string"
        ? response.error.message
        : "Email delivery failed"
    );
  }
  return response;
}

export async function sendPurchaseAccessEmail(purchase: PurchaseRow) {
  if (!purchase.access_email) return { sent: false };
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count, error } = await supabaseAdmin
    .from("access_tokens")
    .select("id", { count: "exact", head: true })
    .eq("purchase_id", purchase.id)
    .eq("purpose", "magic_link")
    .gte("created_at", since);
  if (error) throw error;
  if ((count ?? 0) > 0) return { sent: false, duplicate: true };
  const url = await createMagicLink(purchase.id);
  await sendEmail({
    to: purchase.access_email,
    subject: "Your private Verba Non Dicta page",
    text: `Your payment is confirmed.\n\nOpen your private page here:\n${url}\n\nThis sign-in link expires in one hour and can be used once. Your letter credits do not expire. If the link expires, request a fresh one from the recovery page.\n\n— Verba Non Dicta`,
  });
  return { sent: true };
}

const recoveryAttempts = new Map<string, number[]>();

export function recoveryRateLimited(key: string) {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const recent = (recoveryAttempts.get(key) ?? []).filter(
    (time) => now - time < windowMs
  );
  recent.push(now);
  recoveryAttempts.set(key, recent);
  return recent.length > 5;
}

export async function sendRecoveryLinks(rawEmail: string) {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) return;

  const { data, error } = await supabaseAdmin
    .from("purchases")
    .select("*")
    .eq("access_email", email)
    .in("status", ["active", "partially_refunded", "pending_payment"])
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) throw error;

  const purchases = (data ?? []) as PurchaseRow[];
  if (!purchases.length) return;

  // Durable per-purchase throttle in addition to the route's IP throttle.
  const links: string[] = [];
  for (const purchase of purchases) {
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count, error: countError } = await supabaseAdmin
      .from("access_tokens")
      .select("id", { count: "exact", head: true })
      .eq("purchase_id", purchase.id)
      .eq("purpose", "magic_link")
      .gte("created_at", since);
    if (countError) throw countError;
    if ((count ?? 0) >= 3) continue;
    links.push(await createMagicLink(purchase.id));
  }
  if (!links.length) return;

  await sendEmail({
    to: email,
    subject: "Your Verba Non Dicta sign-in link",
    text: `Open your private page with a fresh sign-in link:\n\n${links.join("\n\n")}\n\nEach link expires in one hour and can be used once. If you did not request this, ignore this email.\n\n— Verba Non Dicta`,
  });
}

export async function listPurchaseRequests(purchaseId: string) {
  const { data, error } = await supabaseAdmin
    .from("requests")
    .select("*")
    .eq("purchase_id", purchaseId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as SubmissionRow[];
}

export async function deletePurchaseRequest(
  purchase: PurchaseRow,
  requestId: string
) {
  const { data: existing, error: findError } = await supabaseAdmin
    .from("requests")
    .select("*")
    .eq("id", requestId)
    .eq("purchase_id", purchase.id)
    .maybeSingle();
  if (findError) throw findError;
  if (!existing) return { deleted: false, reason: "not_found" as const };

  const row = existing as SubmissionRow;
  if (row.deleted_at) return { deleted: true, reason: "already_deleted" as const };
  if (row.status === "generating_reply" || row.status === "sending_email") {
    return { deleted: false, reason: "processing" as const };
  }

  const { error } = await supabaseAdmin
    .from("requests")
    .update({
      status: "deleted",
      deleted_at: new Date().toISOString(),
      email: null,
      sender_name: null,
      recipient_name: null,
      message_text: null,
      message_language: null,
      reply_text: null,
      reply_generated_at: null,
      token: null,
      token_hash: null,
      error_code: null,
      error_message: null,
      processing_started_at: null,
    })
    .eq("id", requestId)
    .eq("purchase_id", purchase.id);
  if (error) throw error;
  return { deleted: true, reason: "deleted" as const };
}
