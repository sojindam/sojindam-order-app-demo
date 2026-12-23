import { getNotificationSettings, listWebhookDeliveries, saveNotificationSettings } from "@/lib/db";
import { assertSameOrigin, jsonError, jsonOk, readJson } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";
import { firstZodError, notificationSettingsSchema } from "@/lib/validations";
import { assertSafeWebhookUrl } from "@/lib/webhook";

export async function GET() {
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);
  return jsonOk({
    ok: true,
    settings: await getNotificationSettings(),
    deliveries: await listWebhookDeliveries(10),
  });
}

export async function PATCH(request: Request) {
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const parsed = notificationSettingsSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(firstZodError(parsed.error));

  if (parsed.data.webhookUrl) {
    try {
      await assertSafeWebhookUrl(parsed.data.webhookUrl);
    } catch (err) {
      return jsonError(err instanceof Error ? err.message : "웹훅 URL을 확인해 주세요.");
    }
  }

  await saveNotificationSettings(parsed.data);
  return jsonOk({
    ok: true,
    settings: await getNotificationSettings(),
    deliveries: await listWebhookDeliveries(10),
  });
}
