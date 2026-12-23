import { getNotificationSettings, listWebhookDeliveries } from "@/lib/db";
import { assertSameOrigin, jsonError, jsonOk, rateLimitOrReject } from "@/lib/http";
import { sampleTestPayload } from "@/lib/notify";
import { requireAdminSession } from "@/lib/session";
import { deliverWebhook } from "@/lib/webhook";

export async function POST(request: Request) {
  const limited = await rateLimitOrReject(request, "webhook-test", 10, 10 * 60 * 1000);
  if (limited) return limited;
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const settings = await getNotificationSettings();
  if (!settings.webhookUrl) return jsonError("먼저 웹훅 URL을 저장해 주세요.");

  const delivery = await deliverWebhook(sampleTestPayload(), { force: true });
  return jsonOk({
    ok: true,
    delivery,
    deliveries: await listWebhookDeliveries(10),
  });
}
