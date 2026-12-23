import { deleteCanceledOrder, getOrder, replaceOrder, updateOrderStatus } from "@/lib/db";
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
  return jsonOk({ ok: true, order });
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
  if (order.status !== "접수됨") {
    return jsonError("접수됨 상태의 발주만 수정할 수 있습니다.", 409);
  }

  const parsed = orderWriteSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(firstZodError(parsed.error));
  const resolved = await resolveOrderItems(parsed.data.items);
  if (!resolved.ok) return jsonError(resolved.message);

  const updated = await replaceOrder(id, {
    deliveryDate: parsed.data.deliveryDate,
    note: parsed.data.note ?? "",
    cakePans: resolved.totals.cakePans,
    cookieCount: resolved.totals.cookieCount,
    supplyAmount: resolved.totals.supplyAmount,
    vatAmount: resolved.totals.vatAmount,
    grandTotal: resolved.totals.grandTotal,
    items: resolved.lines,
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

  const params = new URL(request.url).searchParams;
  if (params.get("permanent") === "1" || params.get("hard") === "1") {
    const result = await deleteCanceledOrder(id, auth.partner.id);
    if (result === "missing") return jsonError("발주를 찾을 수 없습니다.", 404);
    if (result === "not_canceled") return jsonError("취소된 발주만 삭제할 수 있습니다.", 409);
    return jsonOk({ ok: true, deletedId: id });
  }

  if (order.status !== "접수됨" && order.status !== "확인완료") {
    return jsonError("납품완료되었거나 이미 취소된 발주는 취소할 수 없습니다.", 409);
  }
  const updated = await updateOrderStatus(id, "취소");
  if (updated) await notifyOrderEvent("order_canceled", updated);
  return jsonOk({ ok: true, order: updated });
}
