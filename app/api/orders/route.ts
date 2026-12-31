import { findOpenOrder, getDepositSettings, insertOrder, listPartnerOrders, replaceOrder } from "@/lib/db";
import { isTooSoonPartnerDeliveryDate } from "@/lib/format";
import { assertSameOrigin, jsonError, jsonOk, rateLimitOrReject, readJson } from "@/lib/http";
import { notifyOrderEvent } from "@/lib/notify";
import { orderContentsChanged } from "@/lib/order-change";
import { resolveOrderItems } from "@/lib/orders";
import { requirePartnerSession } from "@/lib/session";
import { firstZodError, orderWriteSchema } from "@/lib/validations";

export async function GET() {
  const auth = await requirePartnerSession();
  if (!auth) return jsonError("로그인이 필요합니다.", 401);
  return jsonOk({
    ok: true,
    orders: await listPartnerOrders(auth.partner.id),
    deposit: await getDepositSettings(),
  });
}

export async function POST(request: Request) {
  const limited = await rateLimitOrReject(request, "order-write", 40, 10 * 60 * 1000);
  if (limited) return limited;
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);

  const auth = await requirePartnerSession();
  if (!auth) return jsonError("로그인이 필요합니다.", 401);

  const parsed = orderWriteSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(firstZodError(parsed.error));
  if (isTooSoonPartnerDeliveryDate(parsed.data.deliveryDate)) {
    return jsonError("납품일은 내일부터 선택할 수 있습니다.");
  }

  const resolved = await resolveOrderItems(parsed.data.items);
  if (!resolved.ok) return jsonError(resolved.message);

  const existing = await findOpenOrder(auth.partner.id, parsed.data.deliveryDate);
  const payload = {
    deliveryDate: parsed.data.deliveryDate,
    note: parsed.data.note ?? existing?.note ?? "",
    cakePans: resolved.totals.cakePans,
    cookieCount: resolved.totals.cookieCount,
    supplyAmount: resolved.totals.supplyAmount,
    vatAmount: resolved.totals.vatAmount,
    grandTotal: resolved.totals.grandTotal,
    items: resolved.lines,
    depositDepositorName: parsed.data.depositorName ?? auth.partner.name,
  };

  const order = existing
    ? await replaceOrder(existing.id, payload)
    : await insertOrder({ partnerId: auth.partner.id, ...payload });

  if (!existing) {
    await notifyOrderEvent("order_created", order);
  } else if (orderContentsChanged(existing, order)) {
    await notifyOrderEvent("order_updated", order);
  }

  return jsonOk({ ok: true, order, updated: Boolean(existing), deposit: await getDepositSettings() });
}
