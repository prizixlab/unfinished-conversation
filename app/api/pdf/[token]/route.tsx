import { NextResponse } from "next/server";
import { getSubmissionByToken, RESULT_VISIBLE_STATUSES } from "@/lib/submissions";
import { pdfHeaders, renderReplyPdf } from "@/lib/replyPdf";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: { token: string } }) {
  const data = await getSubmissionByToken(params.token);

  if (!data || !RESULT_VISIBLE_STATUSES.has(data.status) || !data.reply_text) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return new NextResponse(await renderReplyPdf(data.reply_text), {
    headers: pdfHeaders,
  });
}
