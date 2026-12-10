import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE } from "./route";

const { getUser, signOut, deleteUser, deleteBridgeUser } = vi.hoisted(() => ({
  getUser: vi.fn(),
  signOut: vi.fn(),
  deleteUser: vi.fn(),
  deleteBridgeUser: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createCookieClient: async () => ({ auth: { getUser, signOut } }),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { admin: { deleteUser } } }),
}));
vi.mock("@/lib/bridge/client", () => ({ deleteBridgeUser }));

function request(confirmation = "SUPPRIMER", accountId = "current-user") {
  return new Request("https://availo.example/api/user/delete", {
    method: "DELETE",
    body: JSON.stringify({ confirmation, accountId }),
  });
}

describe("account deletion", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://supabase.example");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fake-service-role");
    getUser.mockResolvedValue({ data: { user: { id: "current-user" } }, error: null });
    signOut.mockResolvedValue({ error: null });
    deleteUser.mockResolvedValue({ error: null });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("deletes the authenticated account permanently after revoking its bank connection", async () => {
    expect((await DELETE(request())).status).toBe(204);
    expect(deleteBridgeUser).toHaveBeenCalledWith("current-user");
    expect(deleteUser).toHaveBeenCalledWith("current-user", false);
    expect(deleteBridgeUser.mock.invocationCallOrder[0]).toBeLessThan(deleteUser.mock.invocationCallOrder[0]);
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("requires the confirmation word and a verified account matching the page", async () => {
    expect((await DELETE(request("yes"))).status).toBe(400);
    expect((await DELETE(request("DELETE", "another-user"))).status).toBe(409);
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect((await DELETE(request())).status).toBe(401);
    expect(deleteBridgeUser).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("keeps the authenticated account available for retry if bank cleanup fails", async () => {
    deleteBridgeUser.mockRejectedValue(new Error("Bridge unavailable"));
    expect((await DELETE(request())).status).toBe(500);
    expect(deleteUser).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("does not start deletion when the admin credential is unavailable", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect((await DELETE(request())).status).toBe(503);
    expect(deleteBridgeUser).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });
});
