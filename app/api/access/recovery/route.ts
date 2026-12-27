import { NextResponse } from "next/server";
import {
  recoveryRateLimited,
  sendRecoveryLinks,
} from "@/lib/purchases";
import { normalizeEmail } from "@/lib/submissions";

export const dynamic = "force-dynamic";

const GENERIC = {
  ok: true,
  message:
    "If a purchase uses that email, a fresh sign-in link is on its way.",
};

export async function POST(req: Request) {
  let email = "";
  try {
    const body = (await req.json()) as { email?: unknown };
    email = normalizeEmail(body.email);
  } catch {
    return NextResponse.json(GENERIC);
  }

  const forwardedFor = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const rateKey = `${forwardedFor || "unknown"}:${email}`;
  if (!recoveryRateLimited(rateKey)) {
    try {
      await sendRecoveryLinks(email);
    } catch (error) {
      // Keep the response generic; log only the failure class/message.
      console.error("Recovery email failed", {
        message: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }

  return NextResponse.json(GENERIC);
}
