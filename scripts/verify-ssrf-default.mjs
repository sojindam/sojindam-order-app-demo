const BASE = process.env.BASE_URL || "http://127.0.0.1:3001";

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

const login = await request("/api/auth/admin", { method: "POST", body: { pin: "0000" } });
assert(login.response.ok, "admin login failed");

for (const bad of [
  "http://example.com/hook",
  "http://127.0.0.1:3999/hook",
  "https://127.0.0.1/hook",
  "https://localhost/hook",
  "https://192.168.0.10/hook",
  "https://10.1.2.3/hook",
]) {
  const rejected = await request("/api/admin/notification-settings", {
    method: "PATCH",
    cookie: login.cookie,
    body: {
      webhookUrl: bad,
      onCreated: true,
      onUpdated: true,
      onCanceled: true,
    },
  });
  assert(rejected.response.status === 400, `default SSRF should reject ${bad}: ${JSON.stringify(rejected.json)}`);
  console.log(`PASS default reject ${bad}`);
}
