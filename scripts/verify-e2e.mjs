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
  JSON.stringify(strawberryCakes) === JSON.stringify(["초코생딸기", "딸기 생크림", "딸기 티라미수", "딸기 퐁듀"].sort()),
  `strawberry cakes: ${strawberryCakes}`,
);
assert(menu.json.items.filter((item) => item.name === "초코생딸기").length === 1, "expected exactly one 초코생딸기 row");
assert(!menu.json.items.some((item) => item.name === "딸기 누텔라"), "legacy 딸기 누텔라 should be renamed");
assert(menu.json.items.find((item) => item.name === "초코생딸기")?.unitPrice === 63000, "초코생딸기 price");
assert(menu.json.items.length === 29, `expected 29 menu items, got ${menu.json.items.length}`);
const oneHo = menu.json.items.filter((item) => item.category === "1호");
assert(oneHo.length === 14, `expected 14 1호 cakes, got ${oneHo.length}`);
assert(oneHo.find((item) => item.name === "딸기 생크림 1호")?.unitPrice === 32000, "strawberry 1호 price");
assert(oneHo.find((item) => item.name === "초코생딸기 1호")?.unitPrice === 32000, "초코생딸기 1호 price");
assert(oneHo.filter((item) => item.name === "초코생딸기 1호").length === 1, "expected exactly one 초코생딸기 1호 row");
assert(!oneHo.some((item) => item.name === "딸기 누텔라 1호"), "legacy 딸기 누텔라 1호 should be renamed");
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
assert(order.status === "입금 대기", `new orders must start as 입금 대기, got ${order.status}`);
assert(order.depositConfirmedAt == null, "new orders must not have deposit_confirmed_at");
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

const dailyBeforeDeposit = await request(`/api/admin/daily?date=${deliveryDate}`, { cookie: adminCookie });
assert(dailyBeforeDeposit.response.ok, "daily summary failed");
assert(dailyBeforeDeposit.json.summary.cakePans === 0, "awaiting deposit must stay out of production totals");
assert(
  dailyBeforeDeposit.json.summary.orders.some((item) => item.id === order.id && item.status === "입금 대기"),
  "admin live list should still show awaiting-deposit orders",
);
pass("awaiting-deposit orders stay visible but out of production totals");

const skipConfirm = await request(`/api/admin/orders/${order.id}`, {
  method: "PATCH",
  cookie: adminCookie,
  body: { status: "확인완료" },
});
assert(skipConfirm.response.status === 409, "awaiting deposit cannot skip to 확인완료");

const confirmedDeposit = await request(`/api/admin/orders/${order.id}/confirm-deposit`, {
  method: "POST",
  cookie: adminCookie,
});
assert(confirmedDeposit.response.ok && confirmedDeposit.json.order.status === "확인완료", `deposit confirm failed: ${confirmedDeposit.text}`);
assert(confirmedDeposit.json.order.depositConfirmedAt, "deposit_confirmed_at must be set");
pass("owner deposit confirmation moves the order to 확인완료");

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
assert(Array.isArray(row.items) && row.items.some((item) => item.name === "딸기 생크림" && item.quantity >= 1), "settlement row items missing");
assert(settlement.json.settlement.itemTotals.some((item) => item.name === "쿠키"), "settlement item totals missing");
pass("monthly settlement");

const csv = await request(`/api/admin/settlement/csv?month=${month}`, { cookie: adminCookie });
assert(csv.response.ok, "csv failed");
assert(csv.buffer.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])), "CSV must start with UTF-8 BOM");
assert(csv.text.includes("거래처") && csv.text.includes("쿠키") && csv.text.includes("품목 내역"), "CSV Korean headers");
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

const unauthDelete = await request("/api/admin/partners/missing", { method: "DELETE" });
assert(unauthDelete.response.status === 401, "unauthenticated partner delete should 401");
pass("unauthenticated partner delete returns 401");

const createdPartner = await request("/api/admin/partners", {
  method: "POST",
  cookie: adminCookie,
  body: { name: "  삭제 테스트 카페  ", code: "9090" },
});
assert(createdPartner.response.ok, `partner create failed: ${createdPartner.text}`);
assert(createdPartner.json.partner.name === "삭제 테스트 카페", "partner name should be trimmed");
pass("admin can add a partner");

const duplicateName = await request("/api/admin/partners", {
  method: "POST",
  cookie: adminCookie,
  body: { name: "삭제 테스트 카페", code: "9091" },
});
assert(duplicateName.response.status === 409, "duplicate partner name should 409");
assert(String(duplicateName.json?.message || "").includes("이름"), `duplicate name message: ${duplicateName.text}`);
const duplicateCode = await request("/api/admin/partners", {
  method: "POST",
  cookie: adminCookie,
  body: { name: "다른 테스트 카페", code: "9090" },
});
assert(duplicateCode.response.status === 409, "duplicate partner code should 409");
assert(String(duplicateCode.json?.message || "").includes("코드"), `duplicate code message: ${duplicateCode.text}`);
pass("duplicate partner name and code are rejected");

const deletedPartner = await request(`/api/admin/partners/${createdPartner.json.partner.id}`, {
  method: "DELETE",
  cookie: adminCookie,
});
assert(deletedPartner.response.ok && deletedPartner.json.deleted === true, `partner delete failed: ${deletedPartner.text}`);
const partnersAfterDelete = await request("/api/admin/partners", { cookie: adminCookie });
assert(
  !partnersAfterDelete.json.partners.some((item) => item.id === createdPartner.json.partner.id),
  "deleted partner should leave the admin list",
);
const deletedLogin = await request("/api/auth/partner", {
  method: "POST",
  body: { code: "9090" },
});
assert(deletedLogin.response.status === 401, "deleted partner code should not log in");
pass("deleted partner disappears and its code can no longer log in");

const protectedPartner = await request("/api/admin/partners", {
  method: "POST",
  cookie: adminCookie,
  body: { name: "주문 있는 테스트 카페", code: "9092" },
});
assert(protectedPartner.response.ok, `protected partner create failed: ${protectedPartner.text}`);
const protectedLogin = await request("/api/auth/partner", {
  method: "POST",
  body: { partnerId: protectedPartner.json.partner.id, code: "9092" },
});
assert(protectedLogin.response.ok, `protected partner login failed: ${protectedLogin.text}`);
const protectedOrder = await request("/api/orders", {
  method: "POST",
  cookie: protectedLogin.cookie,
  body: {
    deliveryDate: "2099-01-04",
    items: [{ menuItemId: cookieItem.id, quantity: 1 }],
  },
});
assert(protectedOrder.response.ok, `protected partner order failed: ${protectedOrder.text}`);
const protectedDelete = await request(`/api/admin/partners/${protectedPartner.json.partner.id}`, {
  method: "DELETE",
  cookie: adminCookie,
});
assert(protectedDelete.response.ok, `partner with orders should be deactivated: ${protectedDelete.text}`);
assert(protectedDelete.json.deleted === false && protectedDelete.json.deactivated === true, "order history should block hard delete");
assert(String(protectedDelete.json.message || "").includes("비활성"), "deactivation message missing");
const protectedAfter = await request("/api/admin/partners", { cookie: adminCookie });
const protectedRow = protectedAfter.json.partners.find((item) => item.id === protectedPartner.json.partner.id);
assert(protectedRow && protectedRow.active === false, "partner with orders should stay, inactive");
const protectedLoginAfter = await request("/api/auth/partner", {
  method: "POST",
  body: { partnerId: protectedPartner.json.partner.id, code: "9092" },
});
assert(protectedLoginAfter.response.status === 401, "deactivated partner should not log in");
pass("partner with orders is deactivated instead of deleted");

const cancelTarget = await request("/api/orders", {
  method: "POST",
  cookie: partnerCookie,
  body: {
    deliveryDate: "2099-01-05",
    items: [{ menuItemId: cookieItem.id, quantity: 1 }],
  },
});
assert(cancelTarget.response.ok, `cancel target order failed: ${cancelTarget.text}`);
const adminCanceled = await request(`/api/admin/orders/${cancelTarget.json.order.id}`, {
  method: "PATCH",
  cookie: adminCookie,
  body: { status: "취소" },
});
assert(adminCanceled.response.ok && adminCanceled.json.order.status === "취소", `admin cancel failed: ${adminCanceled.text}`);
const cancelDaily = await request("/api/admin/daily?date=2099-01-05", { cookie: adminCookie });
assert(cancelDaily.json.summary.orderCount === 0, "canceled order should leave production totals");
const cancelNotes = await request("/api/admin/notifications", { cookie: adminCookie });
assert(
  cancelNotes.json.notifications.some((item) => item.event === "order_canceled" && item.orderId === cancelTarget.json.order.id),
  "admin cancel should publish an order_canceled notification",
);
pass("admin cancel updates status, drops production totals, and records a cancel notification");

const liveOrder = await request("/api/orders", {
  method: "POST",
  cookie: partnerCookie,
  body: {
    deliveryDate: "2099-01-06",
    items: [{ menuItemId: cookieItem.id, quantity: 1 }],
  },
});
assert(liveOrder.response.ok, `live order for delete guard failed: ${liveOrder.text}`);
const rejectLiveDelete = await request(`/api/admin/orders/${liveOrder.json.order.id}`, {
  method: "DELETE",
  cookie: adminCookie,
});
assert(rejectLiveDelete.response.status === 409, "non-canceled admin delete should 409");
assert(String(rejectLiveDelete.json?.message || "").includes("취소된 발주만"), `delete guard message: ${rejectLiveDelete.text}`);
const partnerCancelReceived = await request(`/api/orders/${liveOrder.json.order.id}`, {
  method: "DELETE",
  cookie: partnerCookie,
});
assert(partnerCancelReceived.response.ok && partnerCancelReceived.json.order.status === "취소", "partner should cancel 입금 대기 order");
const adminDeleted = await request(`/api/admin/orders/${liveOrder.json.order.id}`, {
  method: "DELETE",
  cookie: adminCookie,
});
assert(adminDeleted.response.ok && adminDeleted.json.deletedId === liveOrder.json.order.id, `admin permanent delete failed: ${adminDeleted.text}`);
pass("non-canceled delete is rejected and canceled orders can be permanently deleted");

const confirmedCancel = await request("/api/orders", {
  method: "POST",
  cookie: partnerCookie,
  body: {
    deliveryDate: "2099-01-07",
    items: [{ menuItemId: cookieItem.id, quantity: 1 }],
  },
});
assert(confirmedCancel.response.ok, `confirmed cancel target failed: ${confirmedCancel.text}`);
const markConfirmed = await request(`/api/admin/orders/${confirmedCancel.json.order.id}/confirm-deposit`, {
  method: "POST",
  cookie: adminCookie,
});
assert(markConfirmed.response.ok, "could not confirm cancel target");
const partnerCanceled = await request(`/api/orders/${confirmedCancel.json.order.id}`, {
  method: "DELETE",
  cookie: partnerCookie,
});
assert(partnerCanceled.response.ok && partnerCanceled.json.order.status === "취소", `partner cancel after 확인완료 failed: ${partnerCanceled.text}`);
const partnerDeleted = await request(`/api/orders/${confirmedCancel.json.order.id}?permanent=1`, {
  method: "DELETE",
  cookie: partnerCookie,
});
assert(!partnerDeleted.response.ok, `partner permanent delete should be rejected: ${partnerDeleted.text}`);
const adminDeletedConfirmed = await request(`/api/admin/orders/${confirmedCancel.json.order.id}`, {
  method: "DELETE",
  cookie: adminCookie,
});
assert(
  adminDeletedConfirmed.response.ok && adminDeletedConfirmed.json.deletedId === confirmedCancel.json.order.id,
  `admin permanent delete after partner cancel failed: ${adminDeletedConfirmed.text}`,
);
pass("partner can cancel a confirmed order and only the owner can permanently delete it");

const TINY_JPEG =
  "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";

const menuAfterSeed = await request("/api/admin/menu", { cookie: adminCookie });
assert(menuAfterSeed.response.ok, "admin menu fetch failed");
const ferrero = menuAfterSeed.json.items.find((item) => item.name === "페레로 로쉐");
const berryTiramisu = menuAfterSeed.json.items.find((item) => item.name === "딸기 티라미수");
const fondue = menuAfterSeed.json.items.find((item) => item.name === "딸기 퐁듀");
const choco = menuAfterSeed.json.items.find((item) => item.name === "초코생딸기");
const ferrero1 = menuAfterSeed.json.items.find((item) => item.name === "페레로 로쉐 1호");
const choco1 = menuAfterSeed.json.items.find((item) => item.name === "초코생딸기 1호");
const carrot = menuAfterSeed.json.items.find((item) => item.name === "당근");
const earlGrey = menuAfterSeed.json.items.find((item) => item.name === "얼그레이 치즈");
const matilda = menuAfterSeed.json.items.find((item) => item.name === "마틸다");
const redVelvet = menuAfterSeed.json.items.find((item) => item.name === "레드벨벳");
const lemon = menuAfterSeed.json.items.find((item) => item.name === "레몬 케이크");
const blackSesame = menuAfterSeed.json.items.find((item) => item.name === "흑임자 인절미");
const plainCream = menuAfterSeed.json.items.find((item) => item.name === "딸기 생크림");
const plainCream1 = menuAfterSeed.json.items.find((item) => item.name === "딸기 생크림 1호");
const tiramisu = menuAfterSeed.json.items.find((item) => item.name === "티라미수");
const tiramisuHo = menuAfterSeed.json.items.find((item) => item.name === "티라미수 1호");
const freshCream = menuAfterSeed.json.items.find((item) => item.name === "생크림");
const freshCream1 = menuAfterSeed.json.items.find((item) => item.name === "생크림 1호");
assert(ferrero?.imageUrl === "/cakes/ferrero-rocher.jpg", `ferrero photo: ${ferrero?.imageUrl}`);
assert(berryTiramisu?.imageUrl === "/cakes/strawberry-tiramisu.jpg", `tiramisu photo: ${berryTiramisu?.imageUrl}`);
assert(fondue?.imageUrl === "/cakes/strawberry-fondue.jpg", `fondue photo: ${fondue?.imageUrl}`);
assert(ferrero1?.imageUrl === "/cakes/ferrero-rocher.jpg", `ferrero 1호 photo: ${ferrero1?.imageUrl}`);
assert(choco?.imageUrl === "/cakes/strawberry-nutella.jpg", `초코생딸기 photo: ${choco?.imageUrl}`);
assert(choco1?.imageUrl === "/cakes/strawberry-nutella.jpg", `초코생딸기 1호 photo: ${choco1?.imageUrl}`);
assert(menuAfterSeed.json.items.filter((item) => item.name === "초코생딸기").length === 1, "admin menu should have one 초코생딸기");
assert(menuAfterSeed.json.items.filter((item) => item.name === "초코생딸기 1호").length === 1, "admin menu should have one 초코생딸기 1호");
assert(!menuAfterSeed.json.items.some((item) => item.name === "딸기 누텔라" || item.name === "딸기 누텔라 1호"), "admin menu should not keep 딸기 누텔라 names");
assert(carrot?.imageUrl === "/cakes/carrot.jpg", `carrot photo: ${carrot?.imageUrl}`);
assert(earlGrey?.imageUrl === "/cakes/earl-grey-cheese.jpg", `earl grey photo: ${earlGrey?.imageUrl}`);
assert(matilda?.imageUrl === "/cakes/matilda.jpg", `matilda photo: ${matilda?.imageUrl}`);
assert(redVelvet?.imageUrl === "/cakes/red-velvet.jpg", `red velvet photo: ${redVelvet?.imageUrl}`);
assert(lemon?.imageUrl === "/cakes/lemon-cake.jpg", `lemon photo: ${lemon?.imageUrl}`);
assert(blackSesame?.imageUrl === "/cakes/black-sesame-injeolmi.jpg", `black sesame photo: ${blackSesame?.imageUrl}`);
assert(plainCream?.imageUrl === "/cakes/strawberry-cream.jpg", `strawberry cream photo: ${plainCream?.imageUrl}`);
assert(plainCream1?.imageUrl === "/cakes/strawberry-cream.jpg", `strawberry cream 1호 photo: ${plainCream1?.imageUrl}`);
assert(tiramisu?.imageUrl === "/cakes/tiramisu.jpg", `tiramisu photo: ${tiramisu?.imageUrl}`);
assert(tiramisuHo?.imageUrl === "/cakes/tiramisu.jpg", `tiramisu 1호 photo: ${tiramisuHo?.imageUrl}`);
assert(freshCream?.imageUrl === "/cakes/fresh-cream.jpg", `fresh cream photo: ${freshCream?.imageUrl}`);
assert(freshCream1?.imageUrl === "/cakes/fresh-cream.jpg", `fresh cream 1호 photo: ${freshCream1?.imageUrl}`);
pass("default real photos attach only to matching cake names");

const rejectFloat = await request(`/api/admin/menu/${strawberry.id}`, {
  method: "PATCH",
  cookie: adminCookie,
  body: { unitPrice: 63000.5 },
});
assert(rejectFloat.response.status === 400, "float price should 400");
const rejectNegative = await request(`/api/admin/menu/${strawberry.id}`, {
  method: "PATCH",
  cookie: adminCookie,
  body: { unitPrice: -1 },
});
assert(rejectNegative.response.status === 400, "negative price should 400");
const rejectString = await request(`/api/admin/menu/${strawberry.id}`, {
  method: "PATCH",
  cookie: adminCookie,
  body: { unitPrice: "64000" },
});
assert(rejectString.response.status === 400, "string price should 400");
const rejectEmpty = await request(`/api/admin/menu/${strawberry.id}`, {
  method: "PATCH",
  cookie: adminCookie,
  body: { unitPrice: null },
});
assert(rejectEmpty.response.status === 400, "empty price should 400");
pass("price updates reject floats, negatives, strings, and empty values");

const snapshotOrder = await request("/api/orders", {
  method: "POST",
  cookie: partnerCookie,
  body: {
    deliveryDate: "2099-01-08",
    items: [{ menuItemId: strawberry.id, quantity: 1 }],
  },
});
assert(snapshotOrder.response.ok, `snapshot order failed: ${snapshotOrder.text}`);
assert(snapshotOrder.json.order.items[0].unitPrice === 63000, "snapshot order should use original price");
const originalGrand = snapshotOrder.json.order.grandTotal;

const priced = await request(`/api/admin/menu/${strawberry.id}`, {
  method: "PATCH",
  cookie: adminCookie,
  body: { unitPrice: 64000 },
});
assert(priced.response.ok && priced.json.item.unitPrice === 64000, `price update failed: ${priced.text}`);
const partnerMenuAfterPrice = await request("/api/menu", { cookie: partnerCookie });
assert(
  partnerMenuAfterPrice.json.items.find((item) => item.id === strawberry.id)?.unitPrice === 64000,
  "partner menu should show updated price",
);
const historical = await request(`/api/orders/${snapshotOrder.json.order.id}`, { cookie: partnerCookie });
assert(historical.json.order.items[0].unitPrice === 63000, "placed order must keep original unit price");
assert(historical.json.order.grandTotal === originalGrand, "placed order must keep original total");
const newPriceOrder = await request("/api/orders", {
  method: "POST",
  cookie: partnerCookie,
  body: {
    deliveryDate: "2099-01-09",
    items: [{ menuItemId: strawberry.id, quantity: 1 }],
  },
});
assert(newPriceOrder.response.ok, `new price order failed: ${newPriceOrder.text}`);
assert(newPriceOrder.json.order.items[0].unitPrice === 64000, "new orders should use updated price");
const restoredPrice = await request(`/api/admin/menu/${strawberry.id}`, {
  method: "PATCH",
  cookie: adminCookie,
  body: { unitPrice: 63000 },
});
assert(restoredPrice.response.ok && restoredPrice.json.item.unitPrice === 63000, "price restore failed");
pass("owner price edits persist for new orders and leave historical snapshots unchanged");

const rejectSvg = await request(`/api/admin/menu/${ferrero.id}`, {
  method: "PATCH",
  cookie: adminCookie,
  body: { imageUrl: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjwvc3ZnPg==" },
});
assert(rejectSvg.response.status === 400, "svg data url should 400");
const rejectJs = await request(`/api/admin/menu/${ferrero.id}`, {
  method: "PATCH",
  cookie: adminCookie,
  body: { imageUrl: "javascript:alert(1)" },
});
assert(rejectJs.response.status === 400, "javascript url should 400");
const uploaded = await request(`/api/admin/menu/${cookieItem.id}`, {
  method: "PATCH",
  cookie: adminCookie,
  body: { imageUrl: TINY_JPEG },
});
assert(uploaded.response.ok && uploaded.json.item.imageUrl === TINY_JPEG, `photo upload failed: ${uploaded.text}`);
const partnerMenuAfterPhoto = await request("/api/menu", { cookie: partnerCookie });
assert(
  partnerMenuAfterPhoto.json.items.find((item) => item.id === cookieItem.id)?.imageUrl === TINY_JPEG,
  "partner menu should show uploaded photo",
);
const removed = await request(`/api/admin/menu/${cookieItem.id}`, {
  method: "PATCH",
  cookie: adminCookie,
  body: { imageUrl: null },
});
assert(removed.response.ok && removed.json.item.imageUrl == null, `photo remove failed: ${removed.text}`);
pass("owner can upload and remove menu photos, and unsafe image URLs are rejected");

const MENU_SCHEMA = `
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS menu_items (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    unit_price INTEGER NOT NULL,
    unit TEXT NOT NULL,
    vat_rate DOUBLE PRECISION NOT NULL,
    available INTEGER NOT NULL DEFAULT 1,
    sold_out INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL,
    image_url TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS partners (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    code TEXT,
    code_salt TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    partner_id TEXT NOT NULL,
    delivery_date TEXT NOT NULL,
    status TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    cake_pans INTEGER NOT NULL,
    cookie_count INTEGER NOT NULL,
    supply_amount INTEGER NOT NULL,
    vat_amount INTEGER NOT NULL,
    grand_total INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS order_items (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    menu_item_id TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    unit_price INTEGER NOT NULL,
    unit TEXT NOT NULL,
    vat_rate DOUBLE PRECISION NOT NULL,
    quantity INTEGER NOT NULL,
    supply_amount INTEGER NOT NULL,
    vat_amount INTEGER NOT NULL,
    line_total INTEGER NOT NULL
  );
`;

function insertLegacyMenuItem(db, item) {
  db.prepare(
    `INSERT INTO menu_items
      (id, name, category, unit_price, unit, vat_rate, available, sold_out, sort_order, image_url, created_at, updated_at)
     VALUES (?, ?, ?, ?, '판', 0.1, ?, ?, ?, ?, ?, ?)`,
  ).run(
    item.id,
    item.name,
    item.category,
    item.unitPrice,
    item.available,
    item.soldOut ?? 0,
    item.sortOrder,
    item.imageUrl ?? null,
    item.stamp,
    item.stamp,
  );
}

function writeLegacyRenameDb(dbPath, scenario) {
  const db = new DatabaseSync(dbPath);
  db.exec(MENU_SCHEMA);
  const stamp = "2026-01-01T00:00:00.000Z";
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("default_cake_photos_v2", "1");
  if (scenario === "single") {
    insertLegacyMenuItem(db, {
      id: "legacy-nutella",
      name: "딸기 누텔라",
      category: "딸기",
      unitPrice: 63000,
      available: 1,
      soldOut: 0,
      sortOrder: 4,
      imageUrl: "/cakes/strawberry-nutella.jpg",
      stamp,
    });
    insertLegacyMenuItem(db, {
      id: "legacy-nutella-1",
      name: "딸기 누텔라 1호",
      category: "1호",
      unitPrice: 32000,
      available: 1,
      soldOut: 1,
      sortOrder: 18,
      imageUrl: "/cakes/strawberry-nutella.jpg",
      stamp,
    });
  } else {
    insertLegacyMenuItem(db, {
      id: "legacy-choco",
      name: "초코생딸기",
      category: "딸기",
      unitPrice: 61000,
      available: 0,
      soldOut: 0,
      sortOrder: 99,
      imageUrl: null,
      stamp,
    });
    insertLegacyMenuItem(db, {
      id: "legacy-nutella",
      name: "딸기 누텔라",
      category: "딸기",
      unitPrice: 63000,
      available: 1,
      soldOut: 1,
      sortOrder: 4,
      imageUrl: "/cakes/strawberry-nutella.jpg",
      stamp,
    });
    insertLegacyMenuItem(db, {
      id: "legacy-choco-1",
      name: "초코생딸기 1호",
      category: "1호",
      unitPrice: 30000,
      available: 0,
      soldOut: 0,
      sortOrder: 98,
      imageUrl: "",
      stamp,
    });
    insertLegacyMenuItem(db, {
      id: "legacy-nutella-1",
      name: "딸기 누텔라 1호",
      category: "1호",
      unitPrice: 32000,
      available: 1,
      soldOut: 0,
      sortOrder: 18,
      imageUrl: "/cakes/strawberry-nutella.jpg",
      stamp,
    });
  }
  db.close();
}

async function waitForHealth(base, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) return;
    } catch {
      // server is still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`server at ${base} did not become healthy`);
}

async function withMigratedServer(scenario, port, run) {
  const dir = mkdtempSync(path.join(tmpdir(), `sojindam-rename-${scenario}-`));
  const dbPath = path.join(dir, "legacy.sqlite");
  writeLegacyRenameDb(dbPath, scenario);
  const child = spawn(
    process.execPath,
    [path.join(process.cwd(), "node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", String(port)],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: "",
        SOJINDAM_DB_PATH: dbPath,
        SOJINDAM_INSECURE_COOKIES: "1",
        PORT: String(port),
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
  const base = `http://127.0.0.1:${port}`;
  let started = false;
  try {
    const exited = new Promise((_, reject) => {
      child.on("exit", (code) => {
        if (!started) reject(new Error(`migration server exited ${code}: ${output}`));
      });
    });
    await Promise.race([waitForHealth(base), exited]);
    started = true;
    await run(base);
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
}

async function readAdminMenu(base) {
  const login = await fetch(`${base}/api/auth/admin`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify({ pin: "0000" }),
  });
  const cookie = (login.headers.getSetCookie?.() ?? []).map((item) => item.split(";")[0]).join("; ");
  assert(login.ok, `migration admin login failed: ${await login.text()}`);
  const menuResponse = await fetch(`${base}/api/admin/menu`, {
    headers: { Cookie: cookie, Origin: base },
  });
  const json = await menuResponse.json();
  assert(menuResponse.ok, `migration admin menu failed: ${JSON.stringify(json)}`);
  return json.items;
}

function assertRenamedCatalog(items, label) {
  const chocoRows = items.filter((item) => item.name === "초코생딸기");
  const choco1Rows = items.filter((item) => item.name === "초코생딸기 1호");
  assert(chocoRows.length === 1, `${label}: expected one 초코생딸기, got ${chocoRows.length}`);
  assert(choco1Rows.length === 1, `${label}: expected one 초코생딸기 1호, got ${choco1Rows.length}`);
  assert(!items.some((item) => item.name === "딸기 누텔라" || item.name === "딸기 누텔라 1호"), `${label}: legacy 누텔라 names remain`);
  assert(chocoRows[0].available === true, `${label}: 초코생딸기 should be active`);
  assert(choco1Rows[0].available === true, `${label}: 초코생딸기 1호 should be active`);
  assert(chocoRows[0].imageUrl === "/cakes/strawberry-nutella.jpg", `${label}: 초코생딸기 photo ${chocoRows[0].imageUrl}`);
  assert(choco1Rows[0].imageUrl === "/cakes/strawberry-nutella.jpg", `${label}: 초코생딸기 1호 photo ${choco1Rows[0].imageUrl}`);
  assert(chocoRows[0].unitPrice === 63000, `${label}: 초코생딸기 price ${chocoRows[0].unitPrice}`);
  assert(choco1Rows[0].unitPrice === 32000, `${label}: 초코생딸기 1호 price ${choco1Rows[0].unitPrice}`);
}

await withMigratedServer("single", 34567, async (base) => {
  const items = await readAdminMenu(base);
  assertRenamedCatalog(items, "single rename");
  const choco = items.find((item) => item.name === "초코생딸기");
  const choco1 = items.find((item) => item.name === "초코생딸기 1호");
  assert(choco.id === "legacy-nutella", `single rename should keep original id, got ${choco.id}`);
  assert(choco1.id === "legacy-nutella-1", `single 1호 rename should keep original id, got ${choco1.id}`);
  assert(choco1.isSoldOut === true, "single rename should preserve sold-out flag");
});
pass("single 딸기 누텔라 rows rename to 초코생딸기 and keep the real photo");

await withMigratedServer("dual", 34568, async (base) => {
  const items = await readAdminMenu(base);
  assertRenamedCatalog(items, "dual coalesce");
  const choco = items.find((item) => item.name === "초코생딸기");
  const choco1 = items.find((item) => item.name === "초코생딸기 1호");
  assert(choco.isSoldOut === true, "dual coalesce should copy sold-out from 딸기 누텔라");
  assert(choco1.isSoldOut === false, "dual 1호 coalesce should copy sold-out from 딸기 누텔라 1호");
});
pass("legacy available=0 초코생딸기 rows coalesce with 딸기 누텔라 and keep the real photo");

console.log(`\n${results.length} checks passed`);
