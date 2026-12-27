import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { getSessionPurchase } from "@/lib/purchases";
import { RESULT_VISIBLE_STATUSES, type SubmissionRow } from "@/lib/submissions";
import { pdfHeaders, renderReplyPdf } from "@/lib/replyPdf";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const purchase = await getSessionPurchase();
  if (!purchase) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { data, error } = await supabaseAdmin
    .from("requests")
    .select("*")
    .eq("id", params.id)
    .eq("purchase_id", purchase.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;

  const row = data as SubmissionRow | null;
  if (!row || !RESULT_VISIBLE_STATUSES.has(row.status) || !row.reply_text) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return new NextResponse(await renderReplyPdf(row.reply_text), {
    headers: pdfHeaders,
  });
}
