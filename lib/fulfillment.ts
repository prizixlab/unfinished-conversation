import { generateResponse } from "@/lib/openai";
import { createDeliveryLink, getPurchaseById } from "@/lib/purchases";
import { resend } from "@/lib/resend";
import { supabaseAdmin } from "@/lib/supabase";
import {
  buildReplyPrompt,
  buildResultUrl,
  claimNextSubmissionForDelivery,
  claimNextSubmissionForGeneration,
  markDeliveryFailure,
  markDeliverySuccess,
  markGenerationFailure,
  markGenerationSuccess,
  type SubmissionRow,
} from "@/lib/submissions";

const BATCH_LIMIT = 5;

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error && "message" in error) {
    return String(error.message);
  }
  return fallback;
}

async function generateForSubmission(submission: SubmissionRow) {
  try {
    const replyText = await generateResponse(buildReplyPrompt(submission));
    if (!replyText) throw new Error("Model returned an empty reply");
    return await markGenerationSuccess(submission, replyText);
  } catch (error) {
    await markGenerationFailure(
      submission,
      "generation_error",
      errorMessage(error, "Unknown generation error")
    );
    throw error;
  }
}

async function deliverSubmission(submission: SubmissionRow) {
  const fromEmail = process.env.FROM_EMAIL ?? "";
  if (!fromEmail) throw new Error("FROM_EMAIL is not configured");

  try {
    let recipientEmail = submission.email;
    let resultUrl: string;

    if (submission.purchase_id) {
      const purchase = await getPurchaseById(submission.purchase_id);
      if (!purchase?.access_email) {
        throw new Error("Purchase is missing an access email");
      }
      recipientEmail = purchase.access_email;
      resultUrl = await createDeliveryLink(purchase.id);
    } else {
      if (!submission.token) {
        throw new Error("Legacy submission is missing a result token");
      }
      resultUrl = buildResultUrl(submission.token);
    }

    if (!recipientEmail) throw new Error("Submission is missing recipient email");

    const resendResponse = await resend.emails.send({
      from: `Verba Non Dicta <${fromEmail}>`,
      to: recipientEmail,
      subject: "Your letter is ready",
      text: `Your letter is ready.\n\nRead it here:\n${resultUrl}\n\nIf you do not see future emails from Verba Non Dicta, check your spam or promotions folder and mark the message as “Not spam.”\n\n— Verba Non Dicta`,
    });

    if ("error" in resendResponse && resendResponse.error) {
      throw new Error(
        typeof resendResponse.error.message === "string"
          ? resendResponse.error.message
          : "Resend reported a delivery failure"
      );
    }

    const providerId =
      "data" in resendResponse &&
      resendResponse.data &&
      typeof resendResponse.data.id === "string"
        ? resendResponse.data.id
        : "id" in resendResponse && typeof resendResponse.id === "string"
          ? resendResponse.id
          : null;

    return await markDeliverySuccess(submission, providerId);
  } catch (error) {
    await markDeliveryFailure(
      submission,
      "email_error",
      errorMessage(error, "Unknown email error")
    );
    throw error;
  }
}

async function claimSubmission(
  requestId: string,
  fromStatus: "queued" | "reply_generated",
  toStatus: "generating_reply" | "sending_email"
) {
  const { data: current, error: currentError } = await supabaseAdmin
    .from("requests")
    .select("generation_attempts, delivery_attempts")
    .eq("id", requestId)
    .eq("status", fromStatus)
    .maybeSingle();
  if (currentError) throw currentError;
  if (!current) return null;

  const { data, error } = await supabaseAdmin
    .from("requests")
    .update({
      status: toStatus,
      processing_started_at: new Date().toISOString(),
      error_code: null,
      error_message: null,
      ...(toStatus === "generating_reply"
        ? { generation_attempts: (current.generation_attempts ?? 0) + 1 }
        : { delivery_attempts: (current.delivery_attempts ?? 0) + 1 }),
    })
    .eq("id", requestId)
    .eq("status", fromStatus)
    .is("deleted_at", null)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return (data as SubmissionRow | null) ?? null;
}

export async function processSubmissionById(requestId: string) {
  const generationClaim = await claimSubmission(
    requestId,
    "queued",
    "generating_reply"
  );
  if (generationClaim) await generateForSubmission(generationClaim);

  const deliveryClaim = await claimSubmission(
    requestId,
    "reply_generated",
    "sending_email"
  );
  if (deliveryClaim) await deliverSubmission(deliveryClaim);
}

export async function processGenerationBatch() {
  let processed = 0;
  for (let index = 0; index < BATCH_LIMIT; index += 1) {
    const submission = await claimNextSubmissionForGeneration();
    if (!submission) break;
    try {
      await generateForSubmission(submission);
      processed += 1;
    } catch {
      // Failure state is recorded on the submission.
    }
  }
  return processed;
}

export async function processDeliveryBatch() {
  let processed = 0;
  for (let index = 0; index < BATCH_LIMIT; index += 1) {
    const submission = await claimNextSubmissionForDelivery();
    if (!submission) break;
    try {
      await deliverSubmission(submission);
      processed += 1;
    } catch {
      // Failure state is recorded on the submission.
    }
  }
  return processed;
}
