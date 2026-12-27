import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { hashBearerToken } from "@/lib/tokens";
import {
  SESSION_COOKIE,
  clearPurchaseSessionCookie,
  siteUrl,
} from "@/lib/purchases";

export const dynamic = "force-dynamic";

export async function POST() {
  const token = cookies().get(SESSION_COOKIE)?.value;
  if (token) {
    await supabaseAdmin
      .from("access_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("token_hash", hashBearerToken(token))
      .eq("purpose", "session")
      .is("revoked_at", null);
  }
  clearPurchaseSessionCookie();
  return NextResponse.redirect(`${siteUrl()}/recover`, { status: 303 });
}
