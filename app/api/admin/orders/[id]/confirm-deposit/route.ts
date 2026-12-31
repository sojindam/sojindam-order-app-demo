import { confirmOrderDeposit } from "@/lib/db";
import { assertSameOrigin, jsonError, jsonOk } from "@/lib/http";
import { notifyOrderEvent } from "@/lib/notify";
import { requireAdminSession } from "@/lib/session";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const { id } = await context.params;
  const result = await confirmOrderDeposit(id);
  if (!result.ok && result.reason === "missing") return jsonError("발주를 찾을 수 없습니다.", 404);
  if (!result.ok) return jsonError("이미 확정되었거나 취소된 발주입니다.", 409);
  await notifyOrderEvent("order_confirmed", result.order);
  return jsonOk({ ok: true, order: result.order });
}
