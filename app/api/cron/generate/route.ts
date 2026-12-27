import { NextResponse } from "next/server";
import {
  processDeliveryBatch,
  processGenerationBatch,
} from "@/lib/fulfillment";
import { supabaseAdmin } from "@/lib/supabase";
import { constantTimeStringEqual } from "@/lib/tokens";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

function getBearerToken(req: Request) {
  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  return auth.slice("Bearer ".length);
}

async function recoverStuckAndFailed() {
  const stuckThreshold = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const resets = [
    supabaseAdmin
      .from("requests")
      .update({ status: "queued", processing_started_at: null })
      .eq("status", "generating_reply")
      .lt("processing_started_at", stuckThreshold)
      .is("deleted_at", null),
    supabaseAdmin
      .from("requests")
      .update({ status: "reply_generated", processing_started_at: null })
      .eq("status", "sending_email")
      .lt("processing_started_at", stuckThreshold)
      .is("deleted_at", null),
    supabaseAdmin
      .from("requests")
      .update({ status: "queued", processing_started_at: null })
      .eq("status", "failed_generation")
      .lt("generation_attempts", 3)
      .is("deleted_at", null),
    supabaseAdmin
      .from("requests")
      .update({ status: "reply_generated", processing_started_at: null })
      .eq("status", "failed_email")
      .lt("delivery_attempts", 3)
      .is("deleted_at", null),
  ];
  for (const reset of resets) {
    const { error } = await reset;
    if (error) throw error;
  }
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const bearerToken = getBearerToken(req);
  if (!secret || !bearerToken || !constantTimeStringEqual(bearerToken, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await recoverStuckAndFailed();
  const generated = await processGenerationBatch();
  const delivered = await processDeliveryBatch();
  const stuckThreshold = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { data: stuckRecords, error: stuckError } = await supabaseAdmin
    .from("requests")
    .select("id, status, processing_started_at")
    .in("status", ["generating_reply", "sending_email"])
    .lt("processing_started_at", stuckThreshold);
  if (stuckError) {
    return NextResponse.json({ error: stuckError.message }, { status: 500 });
  }
  return NextResponse.json({
    ok: true,
    generated,
    delivered,
    stuck: stuckRecords ?? [],
  });
}
