import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3000";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function cookieHeader(response) {
  const raw = response.headers.getSetCookie?.() ?? [];
  return raw.map((item) => item.split(";")[0]).join("; ");
}

async function request(base, pathName, { method = "GET", body, cookie } = {}) {
  const response = await fetch(`${base}${pathName}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      Origin: base,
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

const results = [];
function pass(name) {
  results.push(`PASS ${name}`);
  console.log(`PASS ${name}`);
}

async function loginPartner(base, partnerId, code) {
  const login = await request(base, "/api/auth/partner", {
    method: "POST",
    body: { partnerId, code },
  });
  assert(login.response.ok, `partner login failed: ${login.text}`);
  return login.cookie;
}

async function loginAdmin(base) {
  const login = await request(base, "/api/auth/admin", {
    method: "POST",
    body: { pin: "0000" },
  });
  assert(login.response.ok, `admin login failed: ${login.text}`);
  return login.cookie;
}

const partners = await request(BASE, "/api/partners");
const partnerA = partners.json.partners.find((item) => item.name === "샘플 카페 A");
const partnerB = partners.json.partners.find((item) => item.name === "샘플 카페 B");
assert(partnerA && partnerB, "seed partners missing");

const cookieA = await loginPartner(BASE, partnerA.id, "1001");
const cookieB = await loginPartner(BASE, partnerB.id, "1002");
const adminCookie = await loginAdmin(BASE);

const menu = await request(BASE, "/api/menu", { cookie: cookieA });
const cookieItem = menu.json.items.find((item) => item.name === "쿠키");
assert(cookieItem, "cookie menu missing");

const emptyDeposit = await request(BASE, "/api/deposit-account", { cookie: cookieA });
assert(emptyDeposit.response.ok, `deposit account read failed: ${emptyDeposit.text}`);
assert(emptyDeposit.json.bank_name === "", "bank name should default empty");
assert(emptyDeposit.json.account_number === "", "account number should default empty");
assert(!String(emptyDeposit.json.account_number).includes("35662057001"), "must not seed a bank account");
pass("partner can read empty default deposit settings");

const saved = await request(BASE, "/api/admin/deposit-settings", {
  method: "PATCH",
  cookie: adminCookie,
  body: {
    bankName: "테스트은행",
    accountNumber: "123-456-7890",
    accountHolder: "소진담",
    guideNote: "입금 시 카페명으로 입금해 주세요",
  },
});
assert(saved.response.ok, `save deposit settings failed: ${saved.text}`);
const afterSave = await request(BASE, "/api/deposit-account", { cookie: cookieA });
assert(afterSave.json.account_number === "123-456-7890", "saved account should be readable");
pass("owner can save deposit bank settings");

const created = await request(BASE, "/api/orders", {
  method: "POST",
  cookie: cookieA,
  body: {
    deliveryDate: "2099-02-01",
    items: [{ menuItemId: cookieItem.id, quantity: 2 }],
    status: "확인완료",
    grandTotal: 1,
    depositorName: "  샘플 카페 A  ",
  },
});
assert(created.response.ok, `order create failed: ${created.text}`);
assert(created.json.order.status === "입금 대기", `expected 입금 대기, got ${created.json.order.status}`);
assert(created.json.order.grandTotal === 7000, "server must compute totals");
assert(created.json.order.depositDepositorName === "샘플 카페 A", "depositor name should be trimmed");
pass("new order starts as 입금 대기 and ignores client status/total");

const month = "2099-02";
const settleBefore = await request(BASE, `/api/admin/settlement?month=${month}`, { cookie: adminCookie });
const rowBefore = settleBefore.json.settlement.rows.find((item) => item.partnerName === "샘플 카페 A");
assert(!rowBefore || rowBefore.orderCount === 0, "awaiting deposit must be excluded from settlement");
const dailyBefore = await request(BASE, "/api/admin/daily?date=2099-02-01", { cookie: adminCookie });
assert(dailyBefore.json.summary.orderCount === 0, "awaiting deposit must be excluded from production totals");
assert(dailyBefore.json.summary.orders.some((item) => item.id === created.json.order.id), "admin should still see the order");
pass("awaiting-deposit orders are excluded from settlement and production totals");

const stolen = await request(BASE, `/api/orders/${created.json.order.id}/deposit`, {
  method: "POST",
  cookie: cookieB,
  body: { depositorName: "다른 카페" },
});
assert(stolen.response.status === 404, "other partner must not report deposit");
pass("partner deposit report is scoped to the authenticated partner");

const reported = await request(BASE, `/api/orders/${created.json.order.id}/deposit`, {
  method: "POST",
  cookie: cookieA,
  body: { depositorName: "카페에이" },
});
assert(reported.response.ok, `deposit report failed: ${reported.text}`);
assert(reported.json.order.depositReportedAt, "deposit_reported_at must be set");
assert(reported.json.order.depositDepositorName === "카페에이", "depositor name should update");
assert(reported.json.order.status === "입금 대기", "report must not confirm the order");
const reportedAgain = await request(BASE, `/api/orders/${created.json.order.id}/deposit`, {
  method: "POST",
  cookie: cookieA,
  body: { depositorName: "카페에이수정" },
});
assert(reportedAgain.response.ok && reportedAgain.json.alreadyReported === true, "repeat report should be idempotent");
assert(reportedAgain.json.order.depositDepositorName === "카페에이수정", "repeat report can update depositor name");
pass("partner 입금했어요 sets deposit_reported_at and validates ownership");

const notes = await request(BASE, "/api/admin/notifications", { cookie: adminCookie });
assert(
  notes.json.notifications.some(
    (item) => item.event === "deposit_reported" && item.orderId === created.json.order.id && item.text.includes("입금 확인 요청"),
  ),
  "deposit report should notify the owner",
);
pass("deposit report notifies the owner");

const confirmed = await request(BASE, `/api/admin/orders/${created.json.order.id}/confirm-deposit`, {
  method: "POST",
  cookie: adminCookie,
});
assert(confirmed.response.ok && confirmed.json.order.status === "확인완료", `confirm failed: ${confirmed.text}`);
assert(confirmed.json.order.depositConfirmedAt, "deposit_confirmed_at must be set separately");
assert(confirmed.json.order.depositReportedAt, "reported timestamp must stay");
const doubleConfirm = await request(BASE, `/api/admin/orders/${created.json.order.id}/confirm-deposit`, {
  method: "POST",
  cookie: adminCookie,
});
assert(doubleConfirm.response.status === 409, "double confirm must 409");
pass("owner confirm is atomic and double-confirm returns 409");

const settleAfter = await request(BASE, `/api/admin/settlement?month=${month}`, { cookie: adminCookie });
const rowAfter = settleAfter.json.settlement.rows.find((item) => item.partnerName === "샘플 카페 A");
assert(rowAfter && rowAfter.grandTotal >= 7000, "confirmed order must enter settlement");
const dailyAfter = await request(BASE, "/api/admin/daily?date=2099-02-01", { cookie: adminCookie });
assert(dailyAfter.json.summary.cookieCount >= 2, "confirmed order must enter production totals");
pass("confirmed orders enter settlement and production totals");

const cancelAwaiting = await request(BASE, "/api/orders", {
  method: "POST",
  cookie: cookieA,
  body: { deliveryDate: "2099-02-02", items: [{ menuItemId: cookieItem.id, quantity: 1 }] },
});
assert(cancelAwaiting.json.order.status === "입금 대기", "cancel target should start awaiting deposit");
const partnerCanceled = await request(BASE, `/api/orders/${cancelAwaiting.json.order.id}`, {
  method: "DELETE",
  cookie: cookieA,
});
assert(partnerCanceled.response.ok && partnerCanceled.json.order.status === "취소", "partner can cancel awaiting deposit");
const reportCanceled = await request(BASE, `/api/orders/${cancelAwaiting.json.order.id}/deposit`, {
  method: "POST",
  cookie: cookieA,
  body: {},
});
assert(reportCanceled.response.status === 409, "canceled order cannot report deposit");
const confirmCanceled = await request(BASE, `/api/admin/orders/${cancelAwaiting.json.order.id}/confirm-deposit`, {
  method: "POST",
  cookie: adminCookie,
});
assert(confirmCanceled.response.status === 409, "canceled order cannot be deposit-confirmed");
pass("canceling blocks later deposit report and confirmation");

const ownerCancel = await request(BASE, "/api/orders", {
  method: "POST",
  cookie: cookieA,
  body: { deliveryDate: "2099-02-03", items: [{ menuItemId: cookieItem.id, quantity: 1 }] },
});
const adminCanceled = await request(BASE, `/api/admin/orders/${ownerCancel.json.order.id}`, {
  method: "PATCH",
  cookie: adminCookie,
  body: { status: "취소" },
});
assert(adminCanceled.response.ok && adminCanceled.json.order.status === "취소", "owner can cancel awaiting deposit");
pass("owner can cancel an awaiting-deposit order");

const LEGACY_SCHEMA = `
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS partners (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT, code_salt TEXT NOT NULL, code_hash TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS menu_items (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, unit_price INTEGER NOT NULL, unit TEXT NOT NULL,
    vat_rate DOUBLE PRECISION NOT NULL, available INTEGER NOT NULL DEFAULT 1, sold_out INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL, image_url TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY, partner_id TEXT NOT NULL, delivery_date TEXT NOT NULL, status TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '', cake_pans INTEGER NOT NULL, cookie_count INTEGER NOT NULL,
    supply_amount INTEGER NOT NULL, vat_amount INTEGER NOT NULL, grand_total INTEGER NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS order_items (
    id TEXT PRIMARY KEY, order_id TEXT NOT NULL, menu_item_id TEXT NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL,
    unit_price INTEGER NOT NULL, unit TEXT NOT NULL, vat_rate DOUBLE PRECISION NOT NULL, quantity INTEGER NOT NULL,
    supply_amount INTEGER NOT NULL, vat_amount INTEGER NOT NULL, line_total INTEGER NOT NULL
  );
`;

async function waitForHealth(base, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) return;
    } catch {
      // still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`server at ${base} did not become healthy`);
}

const dir = mkdtempSync(path.join(tmpdir(), "sojindam-deposit-legacy-"));
const dbPath = path.join(dir, "legacy.sqlite");
const db = new DatabaseSync(dbPath);
db.exec(LEGACY_SCHEMA);
const stamp = "2026-01-01T00:00:00.000Z";
db.prepare(
  `INSERT INTO partners (id, name, code, code_salt, code_hash, active, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
).run("legacy-partner", "기존 카페", "1001", "salt", "hash", stamp, stamp);
db.prepare(
  `INSERT INTO orders
    (id, partner_id, delivery_date, status, note, cake_pans, cookie_count, supply_amount, vat_amount, grand_total, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
).run("legacy-order", "legacy-partner", "2099-03-01", "접수됨", "", 1, 0, 3500, 0, 3500, stamp, stamp);
db.close();

const child = spawn(
  process.execPath,
  [path.join(process.cwd(), "node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", "34569"],
  {
    cwd: process.cwd(),
    env: {
      ...process.env,
      DATABASE_URL: "",
      SOJINDAM_DB_PATH: dbPath,
      SOJINDAM_INSECURE_COOKIES: "1",
      PORT: "34569",
      NODE_ENV: "production",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let output = "";
child.stdout.on("data", (chunk) => {
  output += chunk.toString();
});
child.stderr.on("data", (chunk) => {
  output += chunk.toString();
});

try {
  const exited = new Promise((_, reject) => {
    child.on("exit", (code) => reject(new Error(`legacy server exited ${code}: ${output}`)));
  });
  await Promise.race([waitForHealth("http://127.0.0.1:34569"), exited]);
  const legacyAdmin = await loginAdmin("http://127.0.0.1:34569");
  const daily = await request("http://127.0.0.1:34569", "/api/admin/daily?date=2099-03-01", { cookie: legacyAdmin });
  const historical = daily.json.summary.orders.find((item) => item.id === "legacy-order");
  assert(historical, "historical order missing after migration");
  assert(historical.status === "접수됨", `historical order status changed to ${historical.status}`);
  assert(historical.depositReportedAt == null, "historical order should keep null deposit_reported_at");
  assert(historical.depositConfirmedAt == null, "historical order should keep null deposit_confirmed_at");
  assert(daily.json.summary.orderCount === 1, "historical 접수됨 order should stay in production totals");
  const migrated = new DatabaseSync(dbPath);
  const columns = migrated.prepare("PRAGMA table_info(orders)").all().map((column) => column.name);
  migrated.close();
  assert(columns.includes("deposit_reported_at"), "migration should add deposit_reported_at");
  assert(columns.includes("deposit_depositor_name"), "migration should add deposit_depositor_name");
  assert(columns.includes("deposit_confirmed_at"), "migration should add deposit_confirmed_at");
  pass("non-destructive migration keeps historical 접수됨 orders intact");
} finally {
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 3000);
    child.on("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${results.length} checks passed`);
