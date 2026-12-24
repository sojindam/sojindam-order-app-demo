import { assertSameOrigin, jsonError, jsonOk } from "@/lib/http";
import { sendPushToOwners } from "@/lib/push";
import { buildOrderPushPayload, VAPID_UNCONFIGURED_MESSAGE } from "@/lib/push-policy";
import { requireAdminSession } from "@/lib/session";

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const result = await sendPushToOwners(
    buildOrderPushPayload({
      event: "test",
      partnerName: "소진담",
      deliveryDate: "2026-12-24",
      items: [],
    }),
  );

  if (!result.configured) {
    return jsonError(result.message || VAPID_UNCONFIGURED_MESSAGE, 503, {
      sent: 0,
      failed: 0,
      removed: 0,
    });
  }

  return jsonOk({
    ok: true,
    sent: result.sent,
    failed: result.failed,
    removed: result.removed,
  });
}
