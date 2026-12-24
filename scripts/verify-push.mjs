const BASE = process.env.BASE_URL || "http://127.0.0.1:3000";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function cookieHeader(response) {
  const raw = response.headers.getSetCookie?.() ?? [];
  return raw.map((item) => item.split(";")[0]).join("; ");
}

async function request(path, { method = "GET", body, cookie } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      Origin: BASE,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json().catch(() => null);
  return { response, json, cookie: cookieHeader(response) };
}

const unauth = await request("/api/admin/push/config");
assert(unauth.response.status === 401, "unauthenticated push config should 401");

const login = await request("/api/auth/admin", { method: "POST", body: { pin: "0000" } });
assert(login.response.ok, `admin login failed: ${JSON.stringify(login.json)}`);
const cookie = login.cookie;

const config = await request("/api/admin/push/config", { cookie });
assert(config.response.ok, `push config failed: ${JSON.stringify(config.json)}`);
assert(typeof config.json.configured === "boolean", "configured flag missing");
assert(typeof config.json.subscriptionCount === "number", "subscriptionCount missing");
if (!config.json.configured) {
  assert(config.json.publicKey == null, "unconfigured publicKey should be null");
  assert(String(config.json.message || "").includes("푸시 키"), `unconfigured message: ${JSON.stringify(config.json)}`);
}

const badHttp = await request("/api/admin/push/subscribe", {
  method: "POST",
  cookie,
  body: { endpoint: "http://example.com/push", keys: { p256dh: "abc", auth: "xyz" } },
});
assert(badHttp.response.status === 400, `http endpoint should be rejected: ${badHttp.response.status}`);

const missingKeys = await request("/api/admin/push/subscribe", {
  method: "POST",
  cookie,
  body: { endpoint: "https://example.com/push" },
});
assert(missingKeys.response.status === 400, `missing keys should be rejected: ${missingKeys.response.status}`);

const testPush = await request("/api/admin/push/test", { method: "POST", cookie });
if (!config.json.configured) {
  assert(testPush.response.status === 503, `unconfigured test push should 503, got ${testPush.response.status}`);
  assert(String(testPush.json?.message || "").includes("푸시 키"), `unconfigured test message: ${JSON.stringify(testPush.json)}`);
} else {
  assert(testPush.response.ok, `configured test push failed: ${JSON.stringify(testPush.json)}`);
  assert(typeof testPush.json.sent === "number", "sent missing");
}

console.log("PASS push config auth, validation, and unconfigured graceful behavior");
