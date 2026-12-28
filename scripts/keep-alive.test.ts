import assert from "node:assert/strict";
import test from "node:test";
import {
  KEEP_ALIVE_INTERVAL_MS,
  KEEP_ALIVE_PATH,
  KEEP_ALIVE_RETRY_MS,
  isRetryableKeepAliveStatus,
  keepAliveTargetUrl,
  pingKeepAlive,
  startRenderKeepAlive,
} from "../lib/keep-alive.ts";

test("keep-alive stays under Render's 15 minute idle window", () => {
  assert.equal(KEEP_ALIVE_PATH, "/api/live");
  assert.equal(KEEP_ALIVE_INTERVAL_MS < 15 * 60 * 1000, true);
  assert.equal(KEEP_ALIVE_RETRY_MS < KEEP_ALIVE_INTERVAL_MS, true);
});

test("keep-alive target is enabled only on Render with an https public URL", () => {
  assert.equal(keepAliveTargetUrl({}), null);
  assert.equal(keepAliveTargetUrl({ RENDER: "true" }), null);
  assert.equal(
    keepAliveTargetUrl({
      RENDER: "true",
      RENDER_EXTERNAL_URL: "http://sojindam-order-app.onrender.com",
    }),
    null,
  );
  assert.equal(
    keepAliveTargetUrl({
      RENDER: "true",
      RENDER_EXTERNAL_URL: "https://sojindam-order-app.onrender.com/",
      NEXT_PHASE: "phase-production-build",
    }),
    null,
  );
  assert.equal(
    keepAliveTargetUrl({
      RENDER: "true",
      RENDER_EXTERNAL_URL: "https://sojindam-order-app.onrender.com/",
      npm_lifecycle_event: "build",
    }),
    null,
  );
  assert.equal(
    keepAliveTargetUrl({
      RENDER: "true",
      RENDER_EXTERNAL_URL: "https://sojindam-order-app.onrender.com/",
      NEXT_RUNTIME: "edge",
    }),
    null,
  );
  assert.equal(
    keepAliveTargetUrl({
      RENDER: "true",
      RENDER_EXTERNAL_URL: "https://sojindam-order-app.onrender.com/",
      NEXT_RUNTIME: "nodejs",
    }),
    "https://sojindam-order-app.onrender.com/api/live",
  );
});

test("startRenderKeepAlive stays off outside Render", () => {
  assert.equal(startRenderKeepAlive({}), false);
  assert.equal(startRenderKeepAlive({ RENDER: "true" }), false);
});

test("cold-start and rate-limit responses are retryable", () => {
  assert.equal(isRetryableKeepAliveStatus(null), true);
  assert.equal(isRetryableKeepAliveStatus(429), true);
  assert.equal(isRetryableKeepAliveStatus(502), true);
  assert.equal(isRetryableKeepAliveStatus(503), true);
  assert.equal(isRetryableKeepAliveStatus(504), true);
  assert.equal(isRetryableKeepAliveStatus(404), false);
  assert.equal(isRetryableKeepAliveStatus(500), false);
  assert.equal(isRetryableKeepAliveStatus(200), false);
});

test("pingKeepAlive reports HTTP failures without throwing", async () => {
  const ok = await pingKeepAlive("https://example.test/api/live", async () => new Response("{}", { status: 200 }));
  assert.deepEqual(ok, { ok: true, status: 200 });

  const sleeping = await pingKeepAlive("https://example.test/api/live", async () => new Response("bad gateway", { status: 502 }));
  assert.deepEqual(sleeping, { ok: false, status: 502 });

  const network = await pingKeepAlive("https://example.test/api/live", async () => {
    throw new Error("offline");
  });
  assert.deepEqual(network, { ok: false, status: null });
});
