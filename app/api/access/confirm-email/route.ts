import { NextResponse } from "next/server";
import {
  confirmEmailChange,
  createPurchaseSession,
  siteUrl,
} from "@/lib/purchases";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  return NextResponse.redirect(
    `${siteUrl()}/access?mode=email&token=${encodeURIComponent(token)}`
  );
}

export async function POST(req: Request) {
  let token = "";
  try {
    const body = (await req.json()) as { token?: unknown };
    token = typeof body.token === "string" ? body.token : "";
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid link" }, { status: 400 });
  }

  try {
    const purchase = await confirmEmailChange(token);
    if (!purchase) {
      return NextResponse.json(
        { ok: false, error: "This link expired or was already used" },
        { status: 410 }
      );
    }
    await createPurchaseSession(purchase.id);
    return NextResponse.json({
      ok: true,
      redirect: "/private?email=confirmed",
    });
  } catch (error) {
    console.error("Email confirmation failed", {
      message: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json(
      { ok: false, error: "Could not confirm this email" },
      { status: 500 }
    );
  }
}
