import "server-only";
import { insertNotification } from "@/lib/db";
import { publishAdminEvent } from "@/lib/events";
import { formatDeliveryDate, formatKRW } from "@/lib/format";
import { sendOrderPush } from "@/lib/push";
import { deliverWebhook } from "@/lib/webhook";
import type { NotificationRecord, OrderNotifyEvent, OrderNotifyPayload, OrderRecord } from "@/lib/types";

const EVENT_LABEL: Record<OrderNotifyEvent, string> = {
  order_created: "새 발주 접수",
  order_updated: "발주 수정",
  order_confirmed: "입금 확인 완료",
  order_status_changed: "상태 변경",
  order_canceled: "발주 취소",
  deposit_reported: "입금 확인 요청",
};

export function buildOrderNotifyPayload(
  event: OrderNotifyEvent | "test",
  order: Pick<
    OrderRecord,
    | "id"
    | "partnerName"
    | "deliveryDate"
    | "cakePans"
    | "cookieCount"
    | "supplyAmount"
    | "vatAmount"
    | "grandTotal"
    | "note"
    | "status"
    | "createdAt"
    | "items"
  >,
): OrderNotifyPayload {
  const itemSummary = order.items.map((item) => `${item.name} ${item.quantity}${item.unit}`).join(", ");
  const label = event === "test" ? "테스트 알림" : EVENT_LABEL[event];
  const text =
    event === "deposit_reported"
      ? `[입금 확인 요청] ${order.partnerName} · ${formatKRW(order.grandTotal)}`
      : [
          `[소진담 서산점] ${label}`,
          `거래처: ${order.partnerName}`,
          `납품일: ${formatDeliveryDate(order.deliveryDate)}`,
          itemSummary || "품목 없음",
          `케이크 ${order.cakePans}판 · 쿠키 ${order.cookieCount}개`,
          `합계 ${formatKRW(order.grandTotal)}`,
          event === "order_confirmed" || event === "order_status_changed" ? `상태: ${order.status}` : "",
          order.note ? `요청사항: ${order.note}` : "",
        ]
          .filter(Boolean)
          .join("\n");

  return {
    event,
    order_id: order.id,
    partner_name: order.partnerName,
    delivery_date: order.deliveryDate,
    cake_pans: order.cakePans,
    cookie_count: order.cookieCount,
    supply_total: order.supplyAmount,
    vat_total: order.vatAmount,
    grand_total: order.grandTotal,
    items: order.items.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
    })),
    memo: order.note,
    status: order.status,
    created_at: order.createdAt,
    text,
  };
}

export async function notifyOrderEvent(event: OrderNotifyEvent, order: OrderRecord): Promise<NotificationRecord | null> {
  try {
    const payload = buildOrderNotifyPayload(event, order);
    const notification = await insertNotification({
      event,
      orderId: order.id,
      partnerName: order.partnerName,
      deliveryDate: order.deliveryDate,
      itemSummary: order.items.map((item) => `${item.name} ${item.quantity}${item.unit}`).join(", "),
      grandTotal: order.grandTotal,
      text: payload.text,
      payload: JSON.stringify(payload),
    });
    publishAdminEvent(notification);
    void deliverWebhook(payload).catch(() => undefined);
    void sendOrderPush(event, order).catch(() => undefined);
    return notification;
  } catch {
    return null;
  }
}

export function sampleTestPayload(): OrderNotifyPayload {
  return buildOrderNotifyPayload("test", {
    id: "test-order",
    partnerName: "샘플 카페 A",
    deliveryDate: "2026-12-24",
    cakePans: 2,
    cookieCount: 2,
    supplyAmount: 94000,
    vatAmount: 8700,
    grandTotal: 102700,
    note: "테스트 알림입니다.",
    status: "접수됨",
    createdAt: new Date().toISOString(),
    items: [
      {
        menuItemId: "sample-1",
        name: "딸기 생크림",
        category: "딸기",
        unitPrice: 63000,
        unit: "판",
        vatRate: 0.1,
        quantity: 1,
        supplyAmount: 63000,
        vatAmount: 6300,
        lineTotal: 69300,
      },
      {
        menuItemId: "sample-2",
        name: "티라미수 1호",
        category: "1호",
        unitPrice: 24000,
        unit: "판",
        vatRate: 0.1,
        quantity: 1,
        supplyAmount: 24000,
        vatAmount: 2400,
        lineTotal: 26400,
      },
      {
        menuItemId: "sample-3",
        name: "쿠키",
        category: "쿠키",
        unitPrice: 3500,
        unit: "개",
        vatRate: 0,
        quantity: 2,
        supplyAmount: 7000,
        vatAmount: 0,
        lineTotal: 7000,
      },
    ],
  });
}
