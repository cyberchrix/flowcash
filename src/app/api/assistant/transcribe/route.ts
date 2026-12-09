import { createCookieClient } from "@/lib/supabase/server";

const maxAudioBytes = 2 * 1024 * 1024;
const extensions: Record<string, string> = {
  "audio/webm": "webm",
  "audio/mp4": "mp4",
  "audio/ogg": "ogg",
};

function reply(body: { text: string } | { error: string }, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (request.headers.get("X-Availo-Dictation") !== "1") return reply({ error: "invalid" }, 400);
  const supabase = await createCookieClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) return reply({ error: "auth" }, 401);

  const key = process.env.OPENAI_API_KEY;
  if (!key) return reply({ error: "unavailable" }, 503);
  if (Number(request.headers.get("Content-Length")) > maxAudioBytes + 4096) {
    return reply({ error: "size" }, 413);
  }
  const incoming = await request.formData().catch(() => null);
  const audio = incoming?.get("audio");
  if (!(audio instanceof File) || !audio.size) return reply({ error: "invalid" }, 400);
  if (audio.size > maxAudioBytes) return reply({ error: "size" }, 413);
  const extension = extensions[audio.type.split(";")[0]];
  if (!extension) return reply({ error: "invalid" }, 400);

  const body = new FormData();
  body.set("file", audio, `dictation.${extension}`);
  body.set("model", "gpt-transcribe");
  body.set("language", incoming?.get("locale") === "fr" ? "fr" : "en");
  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body,
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(25_000)]),
  }).catch(() => null);
  if (!response?.ok) return reply({ error: "unavailable" }, response?.status === 429 ? 429 : 502);
  const result = await response.json().catch(() => null);
  if (typeof result?.text !== "string") return reply({ error: "unavailable" }, 502);
  return reply({ text: result.text.trim().slice(0, 2000) });
}
