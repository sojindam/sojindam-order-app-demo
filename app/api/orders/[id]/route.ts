import { cancelPartnerOrder, getDepositSettings, getOrder, replaceOrder } from "@/lib/db";
import { isPartnerEditable } from "@/lib/deposit";
import { assertSameOrigin, jsonError, jsonOk, rateLimitOrReject, readJson } from "@/lib/http";
import { notifyOrderEvent } from "@/lib/notify";
import { resolveOrderItems } from "@/lib/orders";
import { requirePartnerSession } from "@/lib/session";
import { firstZodError, orderWriteSchema } from "@/lib/validations";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePartnerSession();
  if (!auth) return jsonError("로그인이 필요합니다.", 401);
  const { id } = await context.params;
  const order = await getOrder(id);
  if (!order || order.partnerId !== auth.partner.id) {
    return jsonError("발주를 찾을 수 없습니다.", 404);
  }
  return jsonOk({ ok: true, order, deposit: await getDepositSettings() });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const limited = await rateLimitOrReject(request, "order-write", 40, 10 * 60 * 1000);
  if (limited) return limited;
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);

  const auth = await requirePartnerSession();
  if (!auth) return jsonError("로그인이 필요합니다.", 401);
  const { id } = await context.params;
  const order = await getOrder(id);
  if (!order || order.partnerId !== auth.partner.id) {
    return jsonError("발주를 찾을 수 없습니다.", 404);
  }
  if (!isPartnerEditable(order.status)) {
    return jsonError("입금 대기 또는 접수됨 상태의 발주만 수정할 수 있습니다.", 409);
  }

  const parsed = orderWriteSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(firstZodError(parsed.error));
  const resolved = await resolveOrderItems(parsed.data.items);
  if (!resolved.ok) return jsonError(resolved.message);

  const updated = await replaceOrder(id, {
    deliveryDate: parsed.data.deliveryDate,
    note: parsed.data.note ?? order.note,
    cakePans: resolved.totals.cakePans,
    cookieCount: resolved.totals.cookieCount,
    supplyAmount: resolved.totals.supplyAmount,
    vatAmount: resolved.totals.vatAmount,
    grandTotal: resolved.totals.grandTotal,
    items: resolved.lines,
    depositDepositorName: parsed.data.depositorName ?? order.depositDepositorName,
  });
  await notifyOrderEvent("order_updated", updated);
  return jsonOk({ ok: true, order: updated });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const auth = await requirePartnerSession();
  if (!auth) return jsonError("로그인이 필요합니다.", 401);
  const { id } = await context.params;
  const order = await getOrder(id);
  if (!order || order.partnerId !== auth.partner.id) {
    return jsonError("발주를 찾을 수 없습니다.", 404);
  }

  const result = await cancelPartnerOrder(id, auth.partner.id);
  if (!result.ok && result.reason === "missing") return jsonError("발주를 찾을 수 없습니다.", 404);
  if (!result.ok) {
    return jsonError("납품완료되었거나 이미 취소된 발주는 취소할 수 없습니다.", 409);
  }
  await notifyOrderEvent("order_canceled", result.order);
  return jsonOk({ ok: true, order: result.order });
}
