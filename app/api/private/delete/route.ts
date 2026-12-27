import { NextResponse } from "next/server";
import {
  deletePurchaseRequest,
  getSessionPurchase,
} from "@/lib/purchases";

export const dynamic = "force-dynamic";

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

  try {
    const result = await deletePurchaseRequest(purchase, requestId);
    if (!result.deleted && result.reason === "processing") {
      return NextResponse.json(
        {
          ok: false,
          error: "This letter is being prepared and cannot be deleted yet",
        },
        { status: 409 }
      );
    }
    if (!result.deleted) {
      return NextResponse.json({ ok: false, error: "Letter not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === "object" && error && "message" in error
          ? String(error.message)
          : "Unknown error";
    console.error("Letter deletion failed", { message });
    return NextResponse.json(
      { ok: false, error: "Could not delete this letter" },
      { status: 500 }
    );
  }
}
