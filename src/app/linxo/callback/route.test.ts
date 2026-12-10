import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  exchange: vi.fn(),
  importRows: vi.fn(),
}));

vi.mock("@/lib/linxo/client", () => ({
  LINXO_CALLBACK_PATH: "/linxo/callback",
  LINXO_STATE_COOKIE: "availo-linxo-state",
  PRIVATE_HEADERS: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  linxoCallbackUrl: () => new URL("https://availo.example/linxo/callback"),
  linxoEnabled: () => true,
  linxoExchangeCode: mocks.exchange,
  linxoSandboxUser: async () => "linxo-test-user",
  linxoToken: async () => "sandbox-token",
}));
vi.mock("@/lib/supabase/server", () => ({
  createCookieClient: async () => ({ auth: { getUser: mocks.getUser } }),
}));
vi.mock("@/lib/linxo/import", () => ({ importLinxoSandbox: mocks.importRows }));

import { GET } from "./route";

function callback(state: string) {
  return new NextRequest(`https://availo.example/linxo/callback?state=${state}&status=AUTHORIZED&connection_code=test-code`, {
    headers: { Cookie: "availo-linxo-state=expected-state.test-user" },
  });
}

describe("Linxo sandbox callback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: "test-user" } } });
    mocks.exchange.mockResolvedValue(undefined);
    mocks.importRows.mockResolvedValue({ imported: 2 });
  });

  it("exchanges the code and imports for the authenticated sandbox user", async () => {
    const response = await GET(callback("expected-state"));
    expect(mocks.exchange).toHaveBeenCalledWith("sandbox-token", "test-code", "linxo-test-user");
    expect(mocks.importRows).toHaveBeenCalledWith(expect.anything(), "test-user", "sandbox-token", "linxo-test-user");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://availo.example/transactions?linxo=2");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("rejects a callback that was not initiated in the authenticated session", async () => {
    const response = await GET(callback("unrelated-state"));
    expect(mocks.exchange).not.toHaveBeenCalled();
    expect(mocks.importRows).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe("https://availo.example/transactions?linxo=error");
  });
});
