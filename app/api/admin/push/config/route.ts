import { countPushSubscriptions } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/http";
import { getPushPublicConfig } from "@/lib/push";
import { VAPID_UNCONFIGURED_MESSAGE } from "@/lib/push-policy";
import { requireAdminSession } from "@/lib/session";

export async function GET() {
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const config = getPushPublicConfig();
  return jsonOk({
    ok: true,
    configured: config.configured,
    publicKey: config.publicKey,
    subscriptionCount: await countPushSubscriptions(),
    message: config.configured ? null : VAPID_UNCONFIGURED_MESSAGE,
  });
}
