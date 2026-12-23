import { formatDeliveryDate, formatKRW } from "@/lib/format";
import type { OrderRecord } from "@/lib/types";

export function formatKakaoOrder(order: OrderRecord): string {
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

  return lines.join("\n").trim();
}
