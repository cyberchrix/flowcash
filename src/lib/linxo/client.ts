import "server-only";
import { randomUUID } from "node:crypto";
import type { LinxoAccount, LinxoTransaction } from "./map";

const API_ORIGIN = "https://sandbox-api.oxlin.io";
const AUTH_ORIGIN = "https://sandbox-auth.oxlin.io";
const WIDGET_ORIGIN = "https://sandbox-embed.oxlin.io";

export const LINXO_STATE_COOKIE = "availo-linxo-state";
export const LINXO_CALLBACK_PATH = "/linxo/callback";
export const PRIVATE_HEADERS = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

type LinxoUser = { id: string; user_reference?: string };
type LinxoPage = { _links?: { next?: { href: string } } };

export function linxoEnabled() {
  return process.env.NEXT_PUBLIC_LINXO_SANDBOX === "1" && process.env.VERCEL_ENV !== "production";
}

export function linxoCallbackUrl() {
  const url = new URL(process.env.LINXO_SANDBOX_CALLBACK_URL ?? "");
  const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  if ((!localHttp && url.protocol !== "https:") || url.pathname !== LINXO_CALLBACK_PATH || url.username || url.password || url.search || url.hash) {
    throw new Error("Invalid Linxo sandbox callback URL");
  }
  return url;
}

export async function linxoToken() {
  const id = process.env.LINXO_SANDBOX_CLIENT_ID?.trim();
  const secret = process.env.LINXO_SANDBOX_CLIENT_SECRET?.trim();
  if (!id || !secret) throw new Error("Linxo sandbox credentials are missing");
  const response = await fetch(`${AUTH_ORIGIN}/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "X-FWD-Request-ID": randomUUID(),
    },
    body: new URLSearchParams({ grant_type: "client_credentials" }),
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) throw new Error(`Linxo sandbox authentication failed (${response.status})`);
  const body: { access_token?: string } = await response.json();
  if (!body.access_token) throw new Error("Linxo sandbox returned no access token");
  return body.access_token;
}

async function linxoFetch(token: string, path: string, body?: unknown) {
  const url = new URL(path, API_ORIGIN);
  if (url.origin !== API_ORIGIN || !url.pathname.startsWith("/v3/")) throw new Error("Invalid Linxo sandbox URL");
  return fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      "X-FWD-Request-ID": randomUUID(),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    redirect: "error",
  });
}

async function linxoJson<T>(token: string, path: string, body?: unknown): Promise<T> {
  const response = await linxoFetch(token, path, body);
  if (!response.ok) throw new Error(`Linxo sandbox request failed (${response.status})`);
  return response.json();
}

async function linxoList<K extends string, T>(token: string, path: string, key: K): Promise<T[]> {
  const rows: T[] = [];
  const firstUrl = new URL(path, API_ORIGIN);
  const scope = firstUrl.searchParams.get("user_id") ? "user_id" : "user_reference";
  const visited = new Set<string>();
  let next: URL | null = firstUrl;
  while (next) {
    if (next.pathname !== firstUrl.pathname || next.searchParams.get(scope) !== firstUrl.searchParams.get(scope)
      || visited.has(next.href) || visited.size >= 100) {
      throw new Error("Invalid Linxo sandbox pagination");
    }
    visited.add(next.href);
    const result: LinxoPage & Partial<Record<K, T[]>> = await linxoJson(token, next.href);
    const page = result[key];
    if (!Array.isArray(page)) throw new Error("Invalid Linxo sandbox response");
    rows.push(...page);
    const link: string | undefined = result._links?.next?.href;
    next = link ? new URL(link, next) : null;
  }
  return rows;
}

export async function linxoSandboxUser(token: string, reference: string, create = false) {
  const query = new URLSearchParams({ user_reference: reference });
  const find = async () => {
    const users = await linxoList<"users", LinxoUser>(token, `/v3/users?${query}`, "users");
    const matches = users.filter((user) => user.user_reference === reference);
    if (matches.length > 1) throw new Error("Linxo sandbox returned multiple users with the same reference");
    return matches[0]?.id ?? null;
  };
  const existing = await find();
  if (existing || !create) return existing;

  // A deterministic synthetic address makes concurrent creation retryable without sharing the real address.
  const response = await linxoFetch(token, "/v3/users", {
    user_reference: reference, email: `${reference}@availo.example`,
  });
  if (!response.ok && response.status !== 409) throw new Error(`Linxo sandbox user creation failed (${response.status})`);
  const created = await find();
  if (!created) throw new Error("Linxo sandbox user is unavailable");
  return created;
}

export async function linxoWidgetUrl(token: string, linxoUserId: string, callback: URL, locale: "fr" | "en") {
  const session: { session_id?: string; _links?: { add_connection?: string } } = await linxoJson(token, "/v3/widget/widget_session", {
    usage: "ADD_CONNECTION",
    user_id: linxoUserId,
    locale,
    redirect: { url: callback.href, wait_sync_end: true, congrats_bypass_delay: 0 },
    cancel: { url: callback.href },
  });
  const url = new URL(session._links?.add_connection ?? "/v3/widget/add_connection", WIDGET_ORIGIN);
  if (url.origin !== WIDGET_ORIGIN || url.pathname !== "/v3/widget/add_connection" || !session.session_id) {
    throw new Error("Invalid Linxo sandbox widget session");
  }
  url.searchParams.set("session_id", session.session_id);
  return url.href;
}

export async function linxoExchangeCode(token: string, code: string, linxoUserId: string) {
  const connection: { user_id?: string } = await linxoJson(token, "/v3/connections/connection_code", { code });
  if (connection.user_id !== linxoUserId) throw new Error("Linxo sandbox connection belongs to another user");
}

export async function linxoBankData(token: string, linxoUserId: string) {
  const query = new URLSearchParams({ user_id: linxoUserId, limit: "100" });
  const [accounts, transactions] = await Promise.all([
    linxoList<"accounts", LinxoAccount>(token, `/v3/accounts?${query}`, "accounts"),
    linxoList<"transactions", LinxoTransaction>(token, `/v3/transactions?${query}`, "transactions"),
  ]);
  return { accounts, transactions };
}
