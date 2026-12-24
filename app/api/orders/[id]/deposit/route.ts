import { getOrder, reportOrderDeposit } from "@/lib/db";
import { assertSameOrigin, jsonError, jsonOk, rateLimitOrReject, readJson } from "@/lib/http";
import { notifyOrderEvent } from "@/lib/notify";
import { requirePartnerSession } from "@/lib/session";
import { depositReportSchema, firstZodError } from "@/lib/validations";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const limited = await rateLimitOrReject(request, "order-deposit", 40, 10 * 60 * 1000);
  if (limited) return limited;
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);

  const auth = await requirePartnerSession();
  if (!auth) return jsonError("로그인이 필요합니다.", 401);

  const { id } = await context.params;
  const existing = await getOrder(id);
  if (!existing || existing.partnerId !== auth.partner.id) {
    return jsonError("발주를 찾을 수 없습니다.", 404);
  }

  const parsed = depositReportSchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success) return jsonError(firstZodError(parsed.error));

  const result = await reportOrderDeposit({
    orderId: id,
    partnerId: auth.partner.id,
    depositorName: parsed.data.depositorName,
  });
  if (!result.ok && result.reason === "missing") return jsonError("발주를 찾을 수 없습니다.", 404);
  if (!result.ok) return jsonError("입금 대기 상태의 발주만 입금 완료를 알릴 수 있습니다.", 409);

  await notifyOrderEvent("deposit_reported", result.order);
  return jsonOk({ ok: true, order: result.order, alreadyReported: result.alreadyReported });
}
