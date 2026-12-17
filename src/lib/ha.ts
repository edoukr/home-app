/**
 * Home Assistant REST client. The app reaches the house through the ha-proxy
 * Cloud Run service (Tailscale), with a long-lived token of a non-admin HA user.
 */

type Env = Record<string, string | undefined>;

export type HaConfig = { url: string; token: string };

/** One entity, as `GET /api/states` returns it. */
export type HaState = {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed?: string;
  last_updated?: string;
  /** Last time the entity reported, even with the same value (Home Assistant 2024.3+). */
  last_reported?: string;
};

/** One service call: `POST /api/services/<domain>/<service>`. */
export type HaCall = { domain: string; service: string; data: Record<string, unknown> };

export type HaFailure = { ok: false; reason: "auth" | "down" };

export type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

export const HA_TIMEOUT_MS = 8000;

/** Null until both the URL and a real token are set (Terraform puts "unset" in the secret). */
export function haConfig(env: Env = process.env): HaConfig | null {
  const url = env.HA_URL?.trim().replace(/\/+$/, "");
  const token = env.HA_TOKEN?.trim();
  if (!url || !token || token === "unset") return null;
  return { url, token };
}

async function request(cfg: HaConfig, path: string, init: RequestInit, fetchFn: FetchFn): Promise<Response | HaFailure> {
  try {
    const res = await fetchFn(`${cfg.url}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${cfg.token}`, "content-type": "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(HA_TIMEOUT_MS),
    });
    if (res.status === 401 || res.status === 403) return { ok: false, reason: "auth" };
    if (!res.ok) return { ok: false, reason: "down" };
    return res;
  } catch {
    return { ok: false, reason: "down" };
  }
}

function isState(value: unknown): value is HaState {
  const v = value as HaState;
  return (
    !!v &&
    typeof v.entity_id === "string" &&
    typeof v.state === "string" &&
    !!v.attributes &&
    typeof v.attributes === "object"
  );
}

/** All entity states. Rows that don't look like a state are dropped. */
export async function getStates(
  cfg: HaConfig,
  fetchFn: FetchFn = fetch,
): Promise<{ ok: true; states: HaState[] } | HaFailure> {
  const res = await request(cfg, "/api/states", { method: "GET" }, fetchFn);
  if (!(res instanceof Response)) return res;
  try {
    const body: unknown = await res.json();
    if (!Array.isArray(body)) return { ok: false, reason: "down" };
    return { ok: true, states: body.filter(isState) };
  } catch {
    return { ok: false, reason: "down" };
  }
}

export async function callService(cfg: HaConfig, call: HaCall, fetchFn: FetchFn = fetch): Promise<{ ok: true } | HaFailure> {
  const path = `/api/services/${call.domain}/${call.service}`;
  const res = await request(cfg, path, { method: "POST", body: JSON.stringify(call.data) }, fetchFn);
  return res instanceof Response ? { ok: true } : res;
}

/**
 * One recorded state, as `GET /api/history/period` returns it. With `minimal_response`
 * only the first row of an entity has `entity_id` and attributes; later rows are just
 * the state and when it changed.
 */
export type HaHistoryRow = {
  entity_id?: string;
  state: string;
  attributes?: Record<string, unknown>;
  last_changed?: string;
  last_updated?: string;
};

export type HistoryQuery = {
  start: Date;
  end: Date;
  entities: readonly string[];
  /** Keep attributes (light brightness, AC target). Off: only states, a much smaller answer. */
  attributes: boolean;
};

function isRow(value: unknown): value is HaHistoryRow {
  const v = value as HaHistoryRow;
  return !!v && typeof v === "object" && typeof v.state === "string";
}

/**
 * The recorded history of some entities (Home Assistant's own recorder), one list per entity,
 * keyed by entity id. Every change is there, attribute changes too (`significant_changes_only=0`).
 */
export async function getHistory(
  cfg: HaConfig,
  query: HistoryQuery,
  fetchFn: FetchFn = fetch,
): Promise<{ ok: true; history: Record<string, HaHistoryRow[]> } | HaFailure> {
  if (query.entities.length === 0) return { ok: true, history: {} };
  const params = new URLSearchParams({
    filter_entity_id: query.entities.join(","),
    end_time: query.end.toISOString(),
    significant_changes_only: "0",
  });
  const flags = query.attributes ? "" : "&minimal_response&no_attributes";
  const path = `/api/history/period/${encodeURIComponent(query.start.toISOString())}?${params}${flags}`;
  const res = await request(cfg, path, { method: "GET" }, fetchFn);
  if (!(res instanceof Response)) return res;
  try {
    const body: unknown = await res.json();
    if (!Array.isArray(body)) return { ok: false, reason: "down" };
    const history: Record<string, HaHistoryRow[]> = {};
    for (const list of body) {
      if (!Array.isArray(list)) continue;
      const rows = list.filter(isRow);
      const id = rows[0]?.entity_id;
      if (typeof id === "string") history[id] = rows;
    }
    return { ok: true, history };
  } catch {
    return { ok: false, reason: "down" };
  }
}
