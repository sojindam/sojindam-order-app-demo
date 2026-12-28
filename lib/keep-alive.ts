export const KEEP_ALIVE_PATH = "/api/live";
export const KEEP_ALIVE_INTERVAL_MS = 10 * 60 * 1000;
export const KEEP_ALIVE_RETRY_MS = 60 * 1000;
export const KEEP_ALIVE_TIMEOUT_MS = 20 * 1000;
export const KEEP_ALIVE_USER_AGENT = "sojindam-keep-alive";

const STARTED_KEY = Symbol.for("sojindam.keepAliveStarted");

type KeepAliveGlobal = typeof globalThis & {
  [STARTED_KEY]?: boolean;
};

export function isRetryableKeepAliveStatus(status: number | null): boolean {
  return status === null || status === 429 || status === 502 || status === 503 || status === 504;
}

export function keepAliveTargetUrl(env: Record<string, string | undefined> = process.env): string | null {
  if (env.RENDER !== "true") return null;
  if (env.NEXT_PHASE === "phase-production-build") return null;
  if (env.npm_lifecycle_event === "build") return null;
  if (env.NEXT_RUNTIME && env.NEXT_RUNTIME !== "nodejs") return null;

  const base = (env.RENDER_EXTERNAL_URL ?? "").trim().replace(/\/$/, "");
  if (!base.startsWith("https://")) return null;
  return `${base}${KEEP_ALIVE_PATH}`;
}

export async function pingKeepAlive(
  url: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; status: number | null }> {
  try {
    const response = await fetchImpl(url, {
      method: "GET",
      headers: { "user-agent": KEEP_ALIVE_USER_AGENT },
      cache: "no-store",
      redirect: "follow",
      signal: AbortSignal.timeout(KEEP_ALIVE_TIMEOUT_MS),
    });
    return { ok: response.ok, status: response.status };
  } catch {
    return { ok: false, status: null };
  }
}

export function startRenderKeepAlive(env: Record<string, string | undefined> = process.env): boolean {
  const url = keepAliveTargetUrl(env);
  if (!url) return false;

  const globalState = globalThis as KeepAliveGlobal;
  if (globalState[STARTED_KEY]) return true;
  globalState[STARTED_KEY] = true;

  const schedule = (delayMs: number) => {
    const timer = setTimeout(() => {
      void run(url);
    }, delayMs);
    timer.unref?.();
  };

  const run = async (target: string) => {
    const result = await pingKeepAlive(target);
    if (result.ok) {
      console.info(`keep-alive ping ok (${result.status})`);
      schedule(KEEP_ALIVE_INTERVAL_MS);
      return;
    }
    console.warn(`keep-alive ping failed (${result.status ?? "network"})`);
    schedule(isRetryableKeepAliveStatus(result.status) ? KEEP_ALIVE_RETRY_MS : KEEP_ALIVE_INTERVAL_MS);
  };

  console.info(`keep-alive started for ${KEEP_ALIVE_PATH} every ${KEEP_ALIVE_INTERVAL_MS / 60000} minutes`);
  schedule(KEEP_ALIVE_INTERVAL_MS);
  return true;
}
