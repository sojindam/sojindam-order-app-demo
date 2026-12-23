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
  const buffer = Buffer.from(await response.arrayBuffer());
  const text = buffer.toString("utf8");
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { response, text, buffer, json, cookie: cookieHeader(response) };
}

function tomorrowSeoul() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type) => parts.find((part) => part.type === type)?.value;
  const today = `${get("year")}-${get("month")}-${get("day")}`;
  const [y, m, d] = today.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
}

const results = [];
function pass(name) {
  results.push(`PASS ${name}`);
  console.log(`PASS ${name}`);
}

const unauth = await request("/api/orders");
assert(unauth.response.status === 401, "unauthenticated orders should 401");
pass("unauthenticated orders return 401");

const partners = await request("/api/partners");
assert(partners.json?.partners?.length >= 3, "seed partners missing");
const partnerA = partners.json.partners.find((item) => item.name === "샘플 카페 A");
assert(partnerA, "샘플 카페 A missing");
pass("public partner list");

const badLogin = await request("/api/auth/partner", {
  method: "POST",
  body: { partnerId: partnerA.id, code: "9999" },
});
assert(badLogin.response.status === 401, "wrong partner code should 401");
pass("wrong partner code rejected");

const login = await request("/api/auth/partner", {
  method: "POST",
  body: { partnerId: partnerA.id, code: "1001" },
});
assert(login.response.ok, `partner login failed: ${login.text}`);
const partnerCookie = login.cookie;
assert(partnerCookie.includes("sojindam_session="), "session cookie missing");
pass("partner login sets session cookie");

const menu = await request("/api/menu", { cookie: partnerCookie });
assert(menu.response.ok, "menu fetch failed");
assert(menu.json.cutoff === "15:00", `default cutoff should be 15:00, got ${menu.json.cutoff}`);
const strawberry = menu.json.items.find((item) => item.name === "딸기 생크림");
const cookieItem = menu.json.items.find((item) => item.name === "쿠키");
const tiramisu1 = menu.json.items.find((item) => item.name === "티라미수 1호");
assert(strawberry?.unitPrice === 63000 && strawberry.unit === "판" && strawberry.vatRate === 0.1, "strawberry price/vat");
assert(cookieItem?.unitPrice === 3500 && cookieItem.unit === "개" && cookieItem.vatRate === 0, "cookie price/vat");
assert(tiramisu1?.unitPrice === 24000 && tiramisu1.unit === "판", "1호 cake counted as 판");
const categories = [...new Set(menu.json.items.map((item) => item.category))].sort();
assert(JSON.stringify(categories) === JSON.stringify(["1호", "딸기", "일반", "쿠키"].sort()), `unexpected categories: ${categories}`);
const strawberryCakes = menu.json.items.filter((item) => item.category === "딸기").map((item) => item.name).sort();
assert(
  JSON.stringify(strawberryCakes) === JSON.stringify(["딸기 누텔라", "딸기 생크림", "딸기 티라미수", "딸기 퐁듀"].sort()),
  `strawberry cakes: ${strawberryCakes}`,
);
assert(!menu.json.items.some((item) => item.name === "초코생딸기"), "duplicate 초코생딸기 should be gone");
assert(menu.json.items.length === 29, `expected 29 menu items, got ${menu.json.items.length}`);
const oneHo = menu.json.items.filter((item) => item.category === "1호");
assert(oneHo.length === 14, `expected 14 1호 cakes, got ${oneHo.length}`);
assert(oneHo.find((item) => item.name === "딸기 생크림 1호")?.unitPrice === 32000, "strawberry 1호 price");
assert(oneHo.find((item) => item.name === "돼지바 1호")?.unitPrice === 26000, "pig bar 1호 price");
assert(oneHo.find((item) => item.name === "레드벨벳 1호")?.unitPrice === 24000, "red velvet 1호 price");
pass("seeded menu prices, cookie VAT rule, simplified categories, and full 1호 lineup");

const deliveryDate = tomorrowSeoul();
const created = await request("/api/orders", {
  method: "POST",
  cookie: partnerCookie,
  body: {
    deliveryDate,
    note: "검증 발주",
    items: [
      { menuItemId: strawberry.id, quantity: 1 },
      { menuItemId: cookieItem.id, quantity: 2 },
      { menuItemId: tiramisu1.id, quantity: 1 },
    ],
    supplyAmount: 1,
    vatAmount: 1,
    grandTotal: 1,
  },
});
assert(created.response.ok, `order create failed: ${created.text}`);
const order = created.json.order;
assert(order.cakePans === 2, `cake pans expected 2, got ${order.cakePans}`);
assert(order.cookieCount === 2, `cookie count expected 2, got ${order.cookieCount}`);
assert(order.supplyAmount === 63000 + 24000 + 7000, `supply ${order.supplyAmount}`);
assert(order.vatAmount === 6300 + 2400 + 0, `vat ${order.vatAmount}`);
assert(order.grandTotal === 94000 + 8700, `grand ${order.grandTotal}`);
const cookieLine = order.items.find((item) => item.name === "쿠키");
assert(cookieLine.vatAmount === 0, "cookie VAT must be 0");
pass("server VAT math: cakes 10%, cookies 0%, client totals ignored");

const adminDenied = await request("/api/admin/daily", { cookie: partnerCookie });
assert(adminDenied.response.status === 401, "partner must not access admin daily");
pass("partner cannot access admin APIs");

const adminLogin = await request("/api/auth/admin", {
  method: "POST",
  body: { pin: "0000" },
});
assert(adminLogin.response.ok, `admin login failed: ${adminLogin.text}`);
const adminCookie = adminLogin.cookie;
pass("admin login");

const daily = await request(`/api/admin/daily?date=${deliveryDate}`, { cookie: adminCookie });
assert(daily.response.ok, "daily summary failed");
assert(daily.json.summary.cakePans >= 2, "production cake pans");
assert(daily.json.summary.cookieCount >= 2, "production cookie count");
const prodCookie = daily.json.summary.production.find((row) => row.name === "쿠키");
const prodBerry = daily.json.summary.production.find((row) => row.name === "딸기 생크림");
assert(prodCookie?.quantity >= 2 && prodCookie.unit === "개", "cookie production unit");
assert(prodBerry?.quantity >= 1 && prodBerry.unit === "판", "cake production unit");
pass("admin daily production aggregation");

const confirmed = await request(`/api/admin/orders/${order.id}`, {
  method: "PATCH",
  cookie: adminCookie,
  body: { status: "확인완료" },
});
assert(confirmed.json.order.status === "확인완료", "status transition failed");
pass("admin status transition");

const editBlocked = await request(`/api/orders/${order.id}`, {
  method: "PATCH",
  cookie: partnerCookie,
  body: {
    deliveryDate,
    items: [{ menuItemId: strawberry.id, quantity: 3 }],
  },
});
assert(editBlocked.response.status === 409, "confirmed order should not be editable");
pass("partner cannot edit after 확인완료");

const month = deliveryDate.slice(0, 7);
const settlement = await request(`/api/admin/settlement?month=${month}`, { cookie: adminCookie });
assert(settlement.response.ok, "settlement failed");
const row = settlement.json.settlement.rows.find((item) => item.partnerName === "샘플 카페 A");
assert(row, "settlement row missing");
assert(row.vatAmount >= 8700, "settlement VAT");
pass("monthly settlement");

const csv = await request(`/api/admin/settlement/csv?month=${month}`, { cookie: adminCookie });
assert(csv.response.ok, "csv failed");
assert(csv.buffer.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])), "CSV must start with UTF-8 BOM");
assert(csv.text.includes("거래처") && csv.text.includes("쿠키"), "CSV Korean headers");
assert(csv.response.headers.get("content-type")?.includes("text/csv"), "CSV content type");
pass("UTF-8 BOM CSV export");

const soldOut = await request(`/api/admin/menu/${cookieItem.id}`, {
  method: "PATCH",
  cookie: adminCookie,
  body: { isSoldOut: true },
});
assert(soldOut.response.ok, "sold out toggle failed");
assert(soldOut.json.item.isSoldOut === true, "sold out flag missing from admin response");
const partnerMenuAfterSoldOut = await request("/api/menu", { cookie: partnerCookie });
const soldOutCookie = partnerMenuAfterSoldOut.json.items.find((item) => item.id === cookieItem.id);
assert(soldOutCookie?.isSoldOut === true, "partner menu should still show sold-out cookie");
const blockedCookie = await request("/api/orders", {
  method: "POST",
  cookie: partnerCookie,
  body: {
    deliveryDate: "2099-01-02",
    items: [{ menuItemId: cookieItem.id, quantity: 1 }],
  },
});
assert(blockedCookie.response.status === 400, "sold out cookie should be rejected");
assert(
  String(blockedCookie.json?.message || "").includes("쿠키"),
  `sold out message should name the item: ${blockedCookie.text}`,
);
const restored = await request(`/api/admin/menu/${cookieItem.id}`, {
  method: "PATCH",
  cookie: adminCookie,
  body: { isSoldOut: false },
});
assert(restored.response.ok && restored.json.item.isSoldOut === false, "sold out restore failed");
const allowedCookie = await request("/api/orders", {
  method: "POST",
  cookie: partnerCookie,
  body: {
    deliveryDate: "2099-01-03",
    items: [{ menuItemId: cookieItem.id, quantity: 1 }],
  },
});
assert(allowedCookie.response.ok, `cookie order should succeed after restock: ${allowedCookie.text}`);
pass("sold-out toggle keeps item visible, blocks orders, and restock restores ordering");

console.log(`\n${results.length} checks passed`);
