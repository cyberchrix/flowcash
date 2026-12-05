import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

type ForecastCategory = {
  name?: unknown;
  pastCents?: unknown;
  spentCents?: unknown;
  remainingCents?: unknown;
};

function cents(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(Math.round(value), 0) : 0;
}

function cleanSentence(value: unknown) {
  if (typeof value !== "string") return null;
  const sentence = value.replace(/\s+/g, " ").trim();
  if (!sentence || sentence.length > 180) return null;
  return sentence;
}

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          try {
            cookieStore.set({ name, value, ...options });
          } catch {}
        },
        remove(name: string, options: CookieOptions) {
          try {
            cookieStore.set({ name, value: "", ...options });
          } catch {}
        },
      },
    },
  );
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ sentence: null }, { status: 401 });

  const key = process.env.OPENAI_API_KEY;
  if (!key) return NextResponse.json({ sentence: null });

  const body = await request.json().catch(() => null);
  const categories = Array.isArray(body?.categories) ? body.categories as ForecastCategory[] : [];
  const payload = categories.slice(0, 8).map((category) => ({
    name: typeof category.name === "string" ? category.name.slice(0, 40) : "",
    pastCents: Array.isArray(category.pastCents) ? category.pastCents.slice(-6).map(cents) : [],
    spentCents: cents(category.spentCents),
    remainingCents: cents(category.remainingCents),
  })).filter((category) => category.name);
  if (payload.length === 0) return NextResponse.json({ sentence: null });

  const locale = body?.locale === "fr" ? "fr" : "en";
  const response = await fetch(process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: "You explain a household balance forecast. The numbers are already decided. Write one short sentence, in the requested language, about the variable spending still expected. Do not include any amount, digit, or currency sign. Do not mention income. Return JSON {\"sentence\":\"...\"}.",
        },
        {
          role: "user",
          content: JSON.stringify({
            language: locale,
            daysLeft: cents(body?.daysLeft),
            categories: payload,
          }),
        },
      ],
    }),
  });
  if (!response.ok) return NextResponse.json({ sentence: null });
  const result = await response.json();
  try {
    const parsed = JSON.parse(result.choices?.[0]?.message?.content ?? "{}");
    return NextResponse.json({ sentence: cleanSentence(parsed.sentence) });
  } catch {
    return NextResponse.json({ sentence: null });
  }
}
