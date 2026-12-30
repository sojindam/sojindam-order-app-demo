import assert from "node:assert/strict";
import test from "node:test";
import { addDays, isPastDeliveryDate, isTooSoonPartnerDeliveryDate, todaySeoul, tomorrowSeoul } from "../lib/format.ts";

test("today and tomorrow stay on the Seoul calendar", () => {
  const today = todaySeoul();
  assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(tomorrowSeoul(), addDays(today, 1));
});

test("past delivery dates are rejected against Seoul today", () => {
  const today = todaySeoul();
  assert.equal(isPastDeliveryDate(addDays(today, -1)), true);
  assert.equal(isPastDeliveryDate(today), false);
  assert.equal(isPastDeliveryDate(addDays(today, 3)), false);
});

test("partner orders cannot use today or earlier as the delivery date", () => {
  const today = todaySeoul();
  assert.equal(isTooSoonPartnerDeliveryDate(addDays(today, -1)), true);
  assert.equal(isTooSoonPartnerDeliveryDate(today), true);
  assert.equal(isTooSoonPartnerDeliveryDate(tomorrowSeoul()), false);
  assert.equal(isTooSoonPartnerDeliveryDate(addDays(today, 2)), false);
});
