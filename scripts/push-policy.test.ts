import assert from "node:assert/strict";
import test from "node:test";
import {
  buildOrderPushPayload,
  encodePushPayload,
  normalizePushSubscription,
  readVapidConfig,
  shouldRemovePushSubscription,
  VAPID_UNCONFIGURED_MESSAGE,
} from "../lib/push-policy.ts";

test("subscription validation accepts https endpoints with keys", () => {
  const parsed = normalizePushSubscription({
    endpoint: "https://fcm.googleapis.com/fcm/send/example",
    keys: { p256dh: "abcDEF123_-", auth: "xyz789_-" },
  });
  assert.equal(parsed.ok, true);
});

test("subscription validation rejects http, missing keys, and javascript URLs", () => {
  assert.equal(normalizePushSubscription({ endpoint: "http://example.com/push", keys: { p256dh: "abc", auth: "xyz" } }).ok, false);
  assert.equal(normalizePushSubscription({ endpoint: "https://example.com/push", keys: { p256dh: "", auth: "xyz" } }).ok, false);
  assert.equal(normalizePushSubscription({ endpoint: "javascript:alert(1)", keys: { p256dh: "abc", auth: "xyz" } }).ok, false);
});

test("only 404 and 410 prune subscriptions", () => {
  assert.equal(shouldRemovePushSubscription(404), true);
  assert.equal(shouldRemovePushSubscription(410), true);
  assert.equal(shouldRemovePushSubscription(429), false);
  assert.equal(shouldRemovePushSubscription(500), false);
  assert.equal(shouldRemovePushSubscription(503), false);
  assert.equal(shouldRemovePushSubscription(undefined), false);
});

test("missing VAPID env stays unconfigured", () => {
  const config = readVapidConfig({});
  assert.equal(config.configured, false);
  assert.equal(config.publicKey, null);
  assert.equal(VAPID_UNCONFIGURED_MESSAGE.includes("푸시 키"), true);
});

test("order push payload stays short Korean text", () => {
  const payload = buildOrderPushPayload({
    event: "order_created",
    partnerName: "픽쳐스에프",
    deliveryDate: "2026-12-25",
    items: [
      { name: "딸기 티라미수", quantity: 2, unit: "판" },
      { name: "쿠키", quantity: 1, unit: "개" },
    ],
  });
  assert.equal(payload.title, "새 발주 · 픽쳐스에프");
  assert.equal(payload.body, "딸기 티라미수 2판 외 · 12/25 납품");
  assert.ok(encodePushPayload(payload).length < 3993);
});
