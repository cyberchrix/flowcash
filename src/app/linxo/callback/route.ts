import { NextRequest, NextResponse } from "next/server";
import {
  LINXO_CALLBACK_PATH, LINXO_STATE_COOKIE, PRIVATE_HEADERS,
  linxoCallbackUrl, linxoEnabled, linxoExchangeCode, linxoSandboxUser, linxoToken,
} from "@/lib/linxo/client";
import { importLinxoSandbox } from "@/lib/linxo/import";
import { createCookieClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  if (!linxoEnabled()) return new NextResponse(null, { status: 404, headers: PRIVATE_HEADERS });

  let destination: URL;
  try {
    destination = new URL("/transactions", linxoCallbackUrl());
  } catch {
    return new NextResponse(null, { status: 502, headers: PRIVATE_HEADERS });
  }
  try {
    const state = request.nextUrl.searchParams.get("state");
    const code = request.nextUrl.searchParams.get("connection_code");
    const status = request.nextUrl.searchParams.get("status");
    const supabase = await createCookieClient();
    const { data: { user } } = await supabase.auth.getUser();
    const expectedState = request.cookies.get(LINXO_STATE_COOKIE)?.value;
    if (!user || !state || expectedState !== `${state}.${user.id}` || status !== "AUTHORIZED" || !code) {
      throw new Error("Invalid Linxo sandbox callback");
    }

    const token = await linxoToken();
    const linxoUserId = await linxoSandboxUser(token, user.id);
    if (!linxoUserId) throw new Error("Linxo sandbox user is unavailable");
    await linxoExchangeCode(token, code, linxoUserId);
    const { imported } = await importLinxoSandbox(supabase, user.id, token, linxoUserId);
    destination.searchParams.set("linxo", String(imported));
  } catch {
    destination.searchParams.set("linxo", "error");
  }

  const response = NextResponse.redirect(destination, { status: 303, headers: PRIVATE_HEADERS });
  response.cookies.set(LINXO_STATE_COOKIE, "", {
    path: LINXO_CALLBACK_PATH, httpOnly: true, sameSite: "lax", maxAge: 0,
    secure: destination.protocol === "https:",
  });
  return response;
}
