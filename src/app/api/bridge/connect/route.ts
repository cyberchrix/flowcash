import { NextResponse } from "next/server";
import { bridgeAccessToken, bridgeConnectUrl } from "@/lib/bridge/client";
import { createCookieClient } from "@/lib/supabase/server";

function originOf(request: Request) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") ?? "http";
  return host ? `${proto}://${host}` : new URL(request.url).origin;
}

export async function POST(request: Request) {
  try {
    const supabase = await createCookieClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    const email = user.email || `${user.id}@users.availo.app`;
    const token = await bridgeAccessToken(user.id);
    const url = await bridgeConnectUrl(token, email, `${originOf(request)}/bridge/callback`);
    return NextResponse.json({ url });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Connexion Bridge impossible";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
