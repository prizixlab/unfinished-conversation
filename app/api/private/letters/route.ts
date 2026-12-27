import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { getSessionPurchase } from "@/lib/purchases";
import {
  MAX_REQUEST_BYTES,
  parseIntakePayload,
} from "@/lib/submissions";
import { createBearerToken, hashBearerToken } from "@/lib/tokens";
import { logSubmissionEvent } from "@/lib/submissionEvents";
import { processSubmissionById } from "@/lib/fulfillment";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const purchase = await getSessionPurchase();
  if (!purchase) {
    return NextResponse.json({ ok: false, error: "Sign in required" }, { status: 401 });
  }
  if (purchase.status !== "active" && purchase.status !== "partially_refunded") {
    return NextResponse.json(
      { ok: false, error: "This purchase is not active" },
      { status: 403 }
    );
  }
  if (!purchase.access_email) {
    return NextResponse.json(
      { ok: false, error: "Add and confirm an email before writing" },
      { status: 409 }
    );
  }

  const contentLength = Number(req.headers.get("content-length") || "0");
  if (contentLength > MAX_REQUEST_BYTES) {
    return NextResponse.json({ ok: false, error: "Payload too large" }, { status: 413 });
  }

  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  }

  const { senderName, recipientName, messageText, messageLanguage } =
    parseIntakePayload(body);

  if (!senderName || !recipientName || !messageText) {
    return NextResponse.json(
      { ok: false, error: "Missing required fields" },
      { status: 400 }
    );
  }
  if (messageText.length < 20) {
    return NextResponse.json(
      { ok: false, error: "Message is too short" },
      { status: 400 }
    );
  }

  const resultToken = createBearerToken();
  const { data, error } = await supabaseAdmin.rpc("consume_purchase_credit", {
    p_purchase_id: purchase.id,
    p_email: purchase.access_email,
    p_sender_name: senderName,
    p_recipient_name: recipientName,
    p_message_text: messageText,
    p_message_language: messageLanguage,
    p_token_hash: hashBearerToken(resultToken),
  });

  if (error) {
    console.error("Credit consumption failed", { message: error.message });
    return NextResponse.json(
      { ok: false, error: "Could not submit your letter" },
      { status: 500 }
    );
  }

  const row = Array.isArray(data) ? data[0] : null;
  if (!row) {
    return NextResponse.json(
      { ok: false, error: "No letter credits remain" },
      { status: 409 }
    );
  }

  await logSubmissionEvent({
    submissionId: row.id,
    stripeSessionId: purchase.stripe_session_id,
    eventType: "intake_accepted",
    actor: "purchase_credit",
    toStatus: row.status,
    details: { purchase_id: purchase.id },
  });

  let status = row.status;
  try {
    await processSubmissionById(row.id);
    const { data: processed } = await supabaseAdmin
      .from("requests")
      .select("status")
      .eq("id", row.id)
      .maybeSingle();
    status = processed?.status ?? status;
  } catch (error) {
    console.error("Immediate letter fulfillment failed", {
      message:
        error instanceof Error
          ? error.message
          : typeof error === "object" && error && "message" in error
            ? String(error.message)
            : "Unknown error",
    });
  }

  return NextResponse.json({
    ok: true,
    id: row.id,
    status,
    creditsRemaining: Math.max(
      0,
      purchase.credits_total - purchase.credits_used - 1
    ),
  });
}
