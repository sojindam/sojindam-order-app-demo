import { deleteCanceledOrder, getOrder, updateOrderStatus } from "@/lib/db";
import { assertSameOrigin, jsonError, jsonOk, readJson } from "@/lib/http";
import { notifyOrderEvent } from "@/lib/notify";
import { requireAdminSession } from "@/lib/session";
import { firstZodError, orderStatusSchema } from "@/lib/validations";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const { id } = await context.params;
  const order = await getOrder(id);
  if (!order) return jsonError("발주를 찾을 수 없습니다.", 404);

  const parsed = orderStatusSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(firstZodError(parsed.error));

  const updated = await updateOrderStatus(id, parsed.data.status);
  if (updated && parsed.data.status === "취소" && order.status !== "취소") {
    await notifyOrderEvent("order_canceled", updated);
  }
  return jsonOk({ ok: true, order: updated });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const { id } = await context.params;
  const result = await deleteCanceledOrder(id);
  if (result === "missing") return jsonError("발주를 찾을 수 없습니다.", 404);
  if (result === "not_canceled") return jsonError("취소된 발주만 삭제할 수 있습니다.", 409);
  return jsonOk({ ok: true, deletedId: id });
}
