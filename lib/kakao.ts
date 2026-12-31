import { orderStatusLabel } from "@/lib/deposit";
import { formatDeliveryDate, formatKRW } from "@/lib/format";
import type { OrderRecord } from "@/lib/types";

export function formatKakaoOrder(order: OrderRecord, options?: { includeDepositStatus?: boolean }): string {
  const grouped = new Map<string, typeof order.items>();
  for (const item of order.items) {
    const list = grouped.get(item.category) ?? [];
    list.push(item);
    grouped.set(item.category, list);
  }

  const lines = [
    "[소진담 서산점 발주]",
    `거래처: ${order.partnerName}`,
    `납품일: ${formatDeliveryDate(order.deliveryDate)}`,
    "",
  ];

  for (const [category, items] of grouped) {
    lines.push(`■ ${category}`);
    for (const item of items) {
      lines.push(`${item.name} ${item.quantity}${item.unit}`);
    }
    lines.push("");
  }

  if (order.note.trim()) {
    lines.push(`요청사항: ${order.note.trim()}`);
    lines.push("");
  }

  lines.push("────────");
  lines.push(`케이크 ${order.cakePans}판 · 쿠키 ${order.cookieCount}개`);
  lines.push(`공급가액 ${formatKRW(order.supplyAmount)}`);
  lines.push(`부가세 ${formatKRW(order.vatAmount)}`);
  lines.push(`합계 ${formatKRW(order.grandTotal)}`);
  if (options?.includeDepositStatus) {
    lines.push(`입금 상태: ${orderStatusLabel(order)}`);
  }

  return lines.join("\n").trim();
}

export function formatOwnerOrdersCopy(orders: OrderRecord[], deliveryDate: string): string {
  const active = orders.filter((order) => order.status !== "취소");
  const blocks = active.map((order) => formatKakaoOrder(order, { includeDepositStatus: true }));
  const itemTotals = new Map<string, { name: string; quantity: number; unit: string }>();
  let cakePans = 0;
  let cookieCount = 0;
  let grandTotal = 0;

  for (const order of active) {
    cakePans += order.cakePans;
    cookieCount += order.cookieCount;
    grandTotal += order.grandTotal;
    for (const item of order.items) {
      const current = itemTotals.get(item.menuItemId) ?? { name: item.name, quantity: 0, unit: item.unit };
      current.quantity += item.quantity;
      itemTotals.set(item.menuItemId, current);
    }
  }

  const summary = [
    `[${formatDeliveryDate(deliveryDate)} 전체 발주]`,
    ...[...itemTotals.values()].map((item) => `${item.name} ${item.quantity}${item.unit}`),
    `케이크 ${cakePans}판 · 쿠키 ${cookieCount}개`,
    `합계 ${formatKRW(grandTotal)}`,
  ];

  return [...blocks, summary.join("\n")].filter(Boolean).join("\n\n────────\n\n");
}
