import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { deleteBridgeUser } from "@/lib/bridge/client";
import { messages } from "@/lib/i18n/messages";
import { createCookieClient } from "@/lib/supabase/server";

export async function DELETE(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (body?.confirmation !== messages.fr.deleteConfirmWord && body?.confirmation !== messages.en.deleteConfirmWord) {
      return NextResponse.json({ error: "confirmation_required" }, { status: 400 });
    }

    const supabase = await createCookieClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
    }
    if (body.accountId !== user.id) {
      return NextResponse.json({ error: "account_changed" }, { status: 409 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) {
      return NextResponse.json({ error: "unavailable" }, { status: 503 });
    }

    const admin = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Revoke the bank connection before losing the Availo account identifier.
    await deleteBridgeUser(user.id);

    // Foreign keys cascade from auth.users to the user's financial data.
    const { error } = await admin.auth.admin.deleteUser(user.id, false);
    if (error) {
      console.error("Could not delete the Availo user", error.code);
      return NextResponse.json({ error: "deletion_failed" }, { status: 500 });
    }

    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return new NextResponse(null, { status: 204 });
  } catch {
    return NextResponse.json({ error: "deletion_failed" }, { status: 500 });
  }
}
