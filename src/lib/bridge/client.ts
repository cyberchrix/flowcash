const VERSION = "2025-01-15";
const BASE = "https://api.bridgeapi.io";

type BridgeError = Error & { status?: number };

function readEnv(name: string) {
  const value = process.env[name];
  return typeof value === "string" ? value.trim().replace(/^["']|["']$/g, "") : "";
}

function credentials() {
  const id = readEnv("BRIDGE_CLIENT_ID");
  const secret = readEnv("BRIDGE_CLIENT_SECRET");
  if (!id || !secret) {
    throw new Error("Les identifiants Bridge manquent sur le serveur. Ajoute BRIDGE_CLIENT_ID et BRIDGE_CLIENT_SECRET pour Production, puis redéploie.");
  }
  return { id, secret };
}

function errorMessage(data: unknown, status: number) {
  if (data && typeof data === "object") {
    const body = data as { message?: string; errors?: { message?: string }[] };
    const nested = body.errors?.map((item) => item.message).filter(Boolean).join(" ");
    if (nested) return nested;
    if (body.message) return body.message;
  }
  if (status === 401 || status === 403) return "Bridge a refusé les identifiants de l'application.";
  return `Bridge a répondu ${status}.`;
}

export async function bridgeFetch<T>(path: string, init: { method?: string; token?: string; body?: unknown } = {}): Promise<T> {
  const { id, secret } = credentials();
  const headers: Record<string, string> = {
    "Bridge-Version": VERSION,
    "Client-Id": id,
    "Client-Secret": secret,
    Accept: "application/json",
  };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(path.startsWith("http") ? path : `${BASE}${path}`, {
    method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const error = new Error(errorMessage(data, response.status)) as BridgeError;
    error.status = response.status;
    throw error;
  }
  return data as T;
}

export async function bridgeAccessToken(externalUserId: string) {
  try {
    await bridgeFetch("/v3/aggregation/users", {
      body: { external_user_id: externalUserId },
    });
  } catch (error) {
    const status = (error as BridgeError).status;
    const message = error instanceof Error ? error.message.toLowerCase() : "";
    const already = status === 409 || message.includes("already") || message.includes("exist");
    if (!already) throw error;
  }
  const token = await bridgeFetch<{ access_token: string }>("/v3/aggregation/authorization/token", {
    body: { external_user_id: externalUserId },
  });
  if (!token.access_token) throw new Error("Bridge n'a pas renvoyé de jeton.");
  return token.access_token;
}

export async function deleteBridgeUser(externalUserId: string) {
  if (!readEnv("BRIDGE_CLIENT_ID") && !readEnv("BRIDGE_CLIENT_SECRET")) return;
  try {
    const { user } = await bridgeFetch<{ user?: { uuid: string; external_user_id: string } }>(
      "/v3/aggregation/authorization/token",
      { body: { external_user_id: externalUserId } },
    );
    if (!user?.uuid || user.external_user_id !== externalUserId) {
      throw new Error("Bridge did not return the expected user");
    }
    await bridgeFetch(`/v3/aggregation/users/${encodeURIComponent(user.uuid)}`, { method: "DELETE" });
  } catch (error) {
    if ((error as BridgeError).status !== 404) throw error;
  }
}

export async function bridgeConnectUrl(token: string, email: string, callbackUrl: string) {
  const session = await bridgeFetch<{ url: string }>("/v3/aggregation/connect-sessions", {
    token,
    body: { user_email: email, callback_url: callbackUrl },
  });
  if (!session.url) throw new Error("Bridge n'a pas renvoyé de lien de connexion.");
  return session.url;
}

type Page<T> = {
  resources?: T[];
  pagination?: { next_uri?: string | null };
};

export async function bridgeList<T>(token: string, path: string) {
  const rows: T[] = [];
  let next: string | null = path;
  for (let page = 0; page < 40 && next; page += 1) {
    const body: Page<T> = await bridgeFetch<Page<T>>(next, { method: "GET", token });
    rows.push(...(body.resources ?? []));
    const uri = body.pagination?.next_uri;
    next = uri ? uri : null;
  }
  return rows;
}
