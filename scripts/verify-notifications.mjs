import { createHmac } from "node:crypto";
import { createServer } from "node:http";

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
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { response, text, json, cookie: cookieHeader(response) };
}

function pass(name) {
  console.log(`PASS ${name}`);
}

function readSseEvent(cookie, expectedEvent = "order_created", timeoutMs = 8000) {
  return new Promise(async (resolve, reject) => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      reject(new Error("SSE timed out"));
    }, timeoutMs);

    try {
      const response = await fetch(`${BASE}/api/admin/events`, {
        headers: { Cookie: cookie, Accept: "text/event-stream" },
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        throw new Error(`SSE failed: ${response.status}`);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";
        for (const chunk of chunks) {
          const event = chunk.match(/^event: (.+)$/m)?.[1];
          const data = chunk.match(/^data: (.+)$/m)?.[1];
          if (event === expectedEvent && data) {
            clearTimeout(timer);
            controller.abort();
            resolve(JSON.parse(data));
            return;
          }
        }
      }
    } catch (err) {
      if (controller.signal.aborted && err instanceof Error && err.name === "AbortError") return;
      clearTimeout(timer);
      reject(err);
    }
  });
}

const received = [];
const mock = createServer((req, res) => {
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => {
    received.push({
      headers: req.headers,
      body: Buffer.concat(chunks).toString("utf8"),
    });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
  });
});

await new Promise((resolve) => mock.listen(0, "127.0.0.1", resolve));
const mockPort = mock.address().port;
const mockUrl = `http://127.0.0.1:${mockPort}/hook`;

try {
  const unauth = await request("/api/admin/events");
  assert(unauth.response.status === 401, "SSE must require admin session");
  pass("SSE rejects unauthenticated clients");

  const adminLogin = await request("/api/auth/admin", { method: "POST", body: { pin: "0000" } });
  assert(adminLogin.response.ok, "admin login failed");
  const adminCookie = adminLogin.cookie;

  for (const bad of ["http://example.com/hook", "https://192.168.0.10/hook", "https://10.0.0.8/hook", "http://192.168.1.20/hook"]) {
    const rejected = await request("/api/admin/notification-settings", {
      method: "PATCH",
      cookie: adminCookie,
      body: {
        webhookUrl: bad,
        onCreated: true,
        onUpdated: true,
        onCanceled: true,
      },
    });
    assert(rejected.response.status === 400, `expected SSRF/https rejection for ${bad}: ${rejected.text}`);
  }
  pass("SSRF validation rejects http and private LAN IPs");

  const secret = "notify-secret";
  const saved = await request("/api/admin/notification-settings", {
    method: "PATCH",
    cookie: adminCookie,
    body: {
      webhookUrl: mockUrl,
      webhookSecret: secret,
      onCreated: true,
      onUpdated: true,
      onCanceled: true,
    },
  });
  assert(saved.response.ok, `saving local mock webhook failed: ${saved.text}`);
  pass("local mock webhook allowed only for loopback test URL");

  const partners = await request("/api/partners");
  const partner = partners.json.partners.find((item) => item.name === "서산 테스트 카페");
  const partnerLogin = await request("/api/auth/partner", {
    method: "POST",
    body: { partnerId: partner.id, code: "1003" },
  });
  const partnerCookie = partnerLogin.cookie;
  const menu = await request("/api/menu", { cookie: partnerCookie });
  const cookieItem = menu.json.items.find((item) => item.name === "쿠키");

  const deliveryDate = `2097-05-${String((Date.now() % 27) + 1).padStart(2, "0")}`;
  const ssePromise = readSseEvent(adminCookie, "order_created");
  await new Promise((resolve) => setTimeout(resolve, 200));

  const created = await request("/api/orders", {
    method: "POST",
    cookie: partnerCookie,
    body: {
      deliveryDate,
      note: "알림 검증",
      items: [{ menuItemId: cookieItem.id, quantity: 1 }],
    },
  });
  assert(created.response.ok, `order create failed: ${created.text}`);
  assert(created.json.updated !== true, "expected a new order, not an update");

  const sseEvent = await ssePromise;
  assert(sseEvent.event === "order_created", "SSE event type");
  assert(sseEvent.partnerName === "서산 테스트 카페", "SSE partner name");
  pass("SSE stream delivers order_created immediately");

  const notes = await request("/api/admin/notifications", { cookie: adminCookie });
  assert(notes.json.unread >= 1, "unread notifications missing");
  assert(
    notes.json.notifications.some((item) => item.orderId === created.json.order.id && item.event === "order_created"),
    "notification row missing",
  );
  pass("notifications table records the event");

  const marked = await request("/api/admin/notifications", {
    method: "POST",
    cookie: adminCookie,
    body: {},
  });
  assert(marked.json.unread === 0, "mark all read failed");
  pass("notifications can be marked read");

  const started = Date.now();
  while (received.length === 0 && Date.now() - started < 4000) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert(received.length >= 1, "webhook was not received");
  const payload = JSON.parse(received[0].body);
  assert(payload.event === "order_created", "webhook event");
  assert(payload.partner_name === "서산 테스트 카페", "webhook partner");
  assert(typeof payload.text === "string" && payload.text.includes("쿠키"), "webhook Korean text");
  const expected = `sha256=${createHmac("sha256", secret).update(received[0].body).digest("hex")}`;
  assert(received[0].headers["x-sojindam-signature"] === expected, "HMAC signature mismatch");
  pass("outgoing webhook fires with JSON and HMAC signature");

  const logs = await request("/api/admin/notification-settings", { cookie: adminCookie });
  assert(logs.json.deliveries.some((item) => item.success && item.event === "order_created"), "delivery log missing");
  pass("webhook delivery is logged");
} finally {
  mock.close();
}
