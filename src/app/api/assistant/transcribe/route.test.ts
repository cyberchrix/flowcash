import { afterEach, expect, it, vi } from "vitest";
import { createCookieClient } from "@/lib/supabase/server";
import { POST } from "./route";

vi.mock("@/lib/supabase/server", () => ({ createCookieClient: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("transcribes only supported audio from authenticated users", async () => {
  let user: { id: string } | null = null;
  vi.mocked(createCookieClient).mockImplementation(async () => ({
    auth: { getUser: async () => ({ data: { user } }) },
  }) as unknown as Awaited<ReturnType<typeof createCookieClient>>);
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  const transcribe = vi.fn(async (_url: string, init: RequestInit) => {
    expect(init.body).toBeInstanceOf(FormData);
    const body = init.body as FormData;
    expect(body.get("model")).toBe("gpt-transcribe");
    expect(body.get("language")).toBe("fr");
    expect(body.get("file")).toMatchObject({ name: "dictation.webm" });
    expect([...body.keys()]).toEqual(["file", "model", "language"]);
    return Response.json({ text: " Une question " });
  });
  vi.stubGlobal("fetch", transcribe);

  const record = (type: string) => {
    const body = new FormData();
    body.set("audio", new Blob(["test"], { type }));
    body.set("locale", "fr");
    return POST(new Request("http://localhost/api/assistant/transcribe", {
      method: "POST",
      headers: { "X-Availo-Dictation": "1" },
      body,
    }));
  };

  expect((await record("audio/webm")).status).toBe(401);
  user = { id: "test-user" };
  expect((await record("text/plain")).status).toBe(400);
  expect(transcribe).not.toHaveBeenCalled();
  const response = await record("audio/webm");
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ text: "Une question" });
  expect(transcribe).toHaveBeenCalledTimes(1);
});
