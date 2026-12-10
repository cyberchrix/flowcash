import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  LINXO_CALLBACK_PATH, LINXO_STATE_COOKIE, PRIVATE_HEADERS,
  linxoCallbackUrl, linxoEnabled, linxoSandboxUser, linxoToken, linxoWidgetUrl,
} from "@/lib/linxo/client";
import { createCookieClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  if (!linxoEnabled()) return new NextResponse(null, { status: 404, headers: PRIVATE_HEADERS });
  try {
    const supabase = await createCookieClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return new NextResponse(null, { status: 401, headers: PRIVATE_HEADERS });

    const callback = linxoCallbackUrl();
    const origin = request.headers.get("origin");
    if (origin && origin !== callback.origin) return new NextResponse(null, { status: 403, headers: PRIVATE_HEADERS });
    const body = await request.json().catch(() => null);
    const token = await linxoToken();
    const linxoUserId = await linxoSandboxUser(token, user.id, true);
    if (!linxoUserId) throw new Error("Missing Linxo sandbox user");
    const state = randomUUID();
    callback.searchParams.set("state", state);
    const url = await linxoWidgetUrl(token, linxoUserId, callback, body?.locale === "fr" ? "fr" : "en");
    const response = NextResponse.json({ url }, { headers: PRIVATE_HEADERS });
    response.cookies.set(LINXO_STATE_COOKIE, `${state}.${user.id}`, {
      path: LINXO_CALLBACK_PATH, httpOnly: true, secure: callback.protocol === "https:",
      sameSite: "lax", maxAge: 15 * 60,
    });
    return response;
  } catch {
    return NextResponse.json({ error: "linxo-connect" }, { status: 502, headers: PRIVATE_HEADERS });
  }
}
