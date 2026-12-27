import { NextResponse } from "next/server";
import { processSubmissionById } from "@/lib/fulfillment";
import { getSessionPurchase } from "@/lib/purchases";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const purchase = await getSessionPurchase();
  if (!purchase) {
    return NextResponse.json({ ok: false, error: "Sign in required" }, { status: 401 });
  }

  let requestId = "";
  try {
    const body = (await req.json()) as { requestId?: unknown };
    requestId = typeof body.requestId === "string" ? body.requestId : "";
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  }
  if (!requestId) {
    return NextResponse.json({ ok: false, error: "Missing letter" }, { status: 400 });
  }

  const { data: request, error: findError } = await supabaseAdmin
    .from("requests")
    .select("id, status, generation_attempts, delivery_attempts, deleted_at")
    .eq("id", requestId)
    .eq("purchase_id", purchase.id)
    .maybeSingle();
  if (findError) {
    return NextResponse.json({ ok: false, error: "Could not load this letter" }, { status: 500 });
  }
  if (!request || request.deleted_at) {
    return NextResponse.json({ ok: false, error: "Letter not found" }, { status: 404 });
  }

  if (request.status === "failed_generation" && request.generation_attempts < 3) {
    await supabaseAdmin
      .from("requests")
      .update({ status: "queued", processing_started_at: null })
      .eq("id", requestId)
      .eq("status", "failed_generation");
  }
  if (request.status === "failed_email" && request.delivery_attempts < 3) {
    await supabaseAdmin
      .from("requests")
      .update({ status: "reply_generated", processing_started_at: null })
      .eq("id", requestId)
      .eq("status", "failed_email");
  }

  try {
    await processSubmissionById(requestId);
  } catch (error) {
    console.error("Letter processing retry failed", {
      message:
        error instanceof Error
          ? error.message
          : typeof error === "object" && error && "message" in error
            ? String(error.message)
            : "Unknown error",
    });
  }

  const { data: processed } = await supabaseAdmin
    .from("requests")
    .select("status")
    .eq("id", requestId)
    .maybeSingle();

  return NextResponse.json({ ok: true, status: processed?.status ?? request.status });
}
