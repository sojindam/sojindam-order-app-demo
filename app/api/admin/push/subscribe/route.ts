import { countPushSubscriptions, deletePushSubscription, upsertPushSubscription } from "@/lib/db";
import { assertSameOrigin, jsonError, jsonOk, readJson } from "@/lib/http";
import { getPushPublicConfig } from "@/lib/push";
import { normalizePushSubscription, VAPID_UNCONFIGURED_MESSAGE } from "@/lib/push-policy";
import { requireAdminSession } from "@/lib/session";

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const parsed = normalizePushSubscription(await readJson(request));
  if (!parsed.ok) return jsonError(parsed.message);

  if (!getPushPublicConfig().configured) {
    return jsonError(VAPID_UNCONFIGURED_MESSAGE, 503);
  }

  const subscription = await upsertPushSubscription({
    endpoint: parsed.value.endpoint,
    p256dh: parsed.value.keys.p256dh,
    auth: parsed.value.keys.auth,
    userAgent: request.headers.get("user-agent")?.slice(0, 300) ?? "",
  });

  return jsonOk({ ok: true, subscriptionCount: await countPushSubscriptions(), id: subscription.id });
}

export async function DELETE(request: Request) {
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const body = (await readJson(request)) as { endpoint?: unknown } | null;
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint.trim() : "";
  if (!endpoint) return jsonError("푸시 구독 주소가 없습니다.");

  const removed = await deletePushSubscription(endpoint);
  return jsonOk({ ok: true, removed });
}
