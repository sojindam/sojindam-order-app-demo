import assert from "node:assert/strict";
import test from "node:test";
import { formatProductionSheetCopy } from "../lib/production-copy.ts";

test("production copy keeps screen order, omits zeros, and ends with totals", () => {
  const text = formatProductionSheetCopy({
    date: "2027-01-01",
    production: [
      { menuItemId: "carrot", name: "당근", category: "일반", unit: "판", quantity: 2 },
      { menuItemId: "zero", name: "생크림", category: "일반", unit: "판", quantity: 0 },
      { menuItemId: "strawberry", name: "딸기 생크림", category: "딸기", unit: "판", quantity: 2 },
      { menuItemId: "cookie", name: "쿠키", category: "쿠키", unit: "개", quantity: 12 },
    ],
    cakePans: 4,
    cookieCount: 12,
    orderCount: 4,
    grandTotal: 252000,
  });

  assert.equal(
    text,
    [
      "[2027-01-01 (금) 생산표]",
      "당근 2판",
      "딸기 생크림 2판",
      "쿠키 12개",
      "케이크 총 4판 · 쿠키 12개",
      "발주 4건",
      "최종 합계 252,000원",
    ].join("\n"),
  );
});

test("empty production sheet still copies the date header and totals", () => {
  const text = formatProductionSheetCopy({
    date: "2027-01-01",
    production: [],
    cakePans: 0,
    cookieCount: 0,
    orderCount: 0,
    grandTotal: 0,
  });

  assert.equal(
    text,
    ["[2027-01-01 (금) 생산표]", "케이크 총 0판 · 쿠키 0개", "발주 0건", "최종 합계 0원"].join("\n"),
  );
});
