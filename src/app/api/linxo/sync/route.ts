import { NextResponse } from "next/server";
import { PRIVATE_HEADERS, linxoCallbackUrl, linxoEnabled, linxoSandboxUser, linxoToken } from "@/lib/linxo/client";
import { importLinxoSandbox } from "@/lib/linxo/import";
import { createCookieClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  if (!linxoEnabled()) return new NextResponse(null, { status: 404, headers: PRIVATE_HEADERS });
  try {
    const supabase = await createCookieClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return new NextResponse(null, { status: 401, headers: PRIVATE_HEADERS });
    const origin = request.headers.get("origin");
    if (origin && origin !== linxoCallbackUrl().origin) return new NextResponse(null, { status: 403, headers: PRIVATE_HEADERS });

    const token = await linxoToken();
    const linxoUserId = await linxoSandboxUser(token, user.id);
    if (!linxoUserId) return NextResponse.json({ error: "linxo-not-connected" }, { status: 409, headers: PRIVATE_HEADERS });
    const result = await importLinxoSandbox(supabase, user.id, token, linxoUserId);
    return NextResponse.json(result, { headers: PRIVATE_HEADERS });
  } catch {
    return NextResponse.json({ error: "linxo-sync" }, { status: 502, headers: PRIVATE_HEADERS });
  }
}
