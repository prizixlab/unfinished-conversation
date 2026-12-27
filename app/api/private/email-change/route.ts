import { NextResponse } from "next/server";
import {
  getSessionPurchase,
  requestEmailChange,
} from "@/lib/purchases";
import { isValidEmail, normalizeEmail } from "@/lib/submissions";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const purchase = await getSessionPurchase();
  if (!purchase) {
    return NextResponse.json({ ok: false, error: "Sign in required" }, { status: 401 });
  }

  let email = "";
  try {
    const body = (await req.json()) as { email?: unknown };
    email = normalizeEmail(body.email);
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  }
  if (!isValidEmail(email)) {
    return NextResponse.json(
      { ok: false, error: "Invalid email address" },
      { status: 400 }
    );
  }

  try {
    const result = await requestEmailChange(purchase, email);
    return NextResponse.json({
      ok: true,
      sent: result.sent,
      message: result.sent
        ? "Check the new email for a confirmation link."
        : "That is already your access email.",
    });
  } catch (error) {
    console.error("Email change request failed", {
      message: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json(
      { ok: false, error: "Could not send the confirmation email" },
      { status: 502 }
    );
  }
}
