export const PUSH_TTL_SECONDS = 3600;
export const PUSH_MAX_PAYLOAD_BYTES = 3993;
export const VAPID_UNCONFIGURED_MESSAGE = "서버 푸시 키가 아직 설정되지 않았습니다.";

export type PushSubscriptionInput = {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
};

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;

export function shouldRemovePushSubscription(statusCode: number | undefined): boolean {
  return statusCode === 404 || statusCode === 410;
}

export function readVapidConfig(env: Record<string, string | undefined> = process.env): {
  configured: boolean;
  publicKey: string | null;
  privateKey: string | null;
  subject: string | null;
} {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim() || "";
  const privateKey = env.VAPID_PRIVATE_KEY?.trim() || "";
  const subject = env.VAPID_SUBJECT?.trim() || "";
  const configured = Boolean(publicKey && privateKey && subject);
  return {
    configured,
    publicKey: configured ? publicKey : publicKey || null,
    privateKey: configured ? privateKey : null,
    subject: configured ? subject : subject || null,
  };
}

export function normalizePushSubscription(
  value: unknown,
): { ok: true; value: PushSubscriptionInput } | { ok: false; message: string } {
  if (!value || typeof value !== "object") {
    return { ok: false, message: "푸시 구독 정보가 올바르지 않습니다." };
  }
  const raw = value as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof raw.endpoint !== "string" || !raw.endpoint.trim()) {
    return { ok: false, message: "푸시 구독 주소가 없습니다." };
  }

  let endpoint: URL;
  try {
    endpoint = new URL(raw.endpoint.trim());
  } catch {
    return { ok: false, message: "푸시 구독 주소가 올바르지 않습니다." };
  }
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password) {
    return { ok: false, message: "푸시 구독 주소는 https:// 만 사용할 수 있습니다." };
  }
  if (raw.endpoint.length > 2048) {
    return { ok: false, message: "푸시 구독 주소가 너무 깁니다." };
  }

  const p256dh = typeof raw.keys?.p256dh === "string" ? raw.keys.p256dh.trim() : "";
  const auth = typeof raw.keys?.auth === "string" ? raw.keys.auth.trim() : "";
  if (!p256dh || !auth) {
    return { ok: false, message: "푸시 구독 키가 없습니다." };
  }
  if (!BASE64URL.test(p256dh) || !BASE64URL.test(auth) || p256dh.length > 200 || auth.length > 100) {
    return { ok: false, message: "푸시 구독 키 형식이 올바르지 않습니다." };
  }

  return {
    ok: true,
    value: {
      endpoint: endpoint.toString(),
      keys: { p256dh, auth },
    },
  };
}

export function buildOrderPushPayload(input: {
  event:
    | "order_created"
    | "order_updated"
    | "order_confirmed"
    | "order_status_changed"
    | "order_canceled"
    | "deposit_reported"
    | "test";
  partnerName: string;
  deliveryDate: string;
  items: Array<{ name: string; quantity: number; unit: string }>;
  grandTotal?: number;
}): { title: string; body: string; url: string; tag: string } {
  const first = input.items[0];
  const itemText = first
    ? `${first.name} ${first.quantity}${first.unit}${input.items.length > 1 ? " 외" : ""}`
    : "품목 없음";
  const [, month, day] = input.deliveryDate.split("-");
  const deliveryLabel = month && day ? `${Number(month)}/${Number(day)} 납품` : "납품일 확인";
  const amountLabel =
    typeof input.grandTotal === "number" ? `${new Intl.NumberFormat("ko-KR").format(input.grandTotal)}원` : "";

  const title =
    input.event === "test"
      ? "소진담 테스트 푸시"
      : input.event === "deposit_reported"
        ? `[입금 확인 요청] ${input.partnerName}${amountLabel ? ` · ${amountLabel}` : ""}`
        : input.event === "order_created"
          ? `새 발주 · ${input.partnerName}`
          : input.event === "order_updated"
            ? `발주 수정 · ${input.partnerName}`
            : input.event === "order_confirmed"
              ? `입금 확인 완료 · ${input.partnerName}`
              : input.event === "order_status_changed"
                ? `상태 변경 · ${input.partnerName}`
                : `발주 취소 · ${input.partnerName}`;

  const body =
    input.event === "test"
      ? "아이폰 잠금화면 알림이 정상적으로 연결되었습니다."
      : input.event === "deposit_reported"
        ? `${input.partnerName} · ${amountLabel || itemText}`
        : `${itemText} · ${deliveryLabel}`;

  return {
    title: title.slice(0, 80),
    body: body.slice(0, 120),
    url: "/admin",
    tag: input.event === "test" ? "sojindam-push-test" : `sojindam-${input.event}`,
  };
}

export function encodePushPayload(payload: { title: string; body: string; url: string; tag: string }): string {
  const encoded = JSON.stringify(payload);
  if (encoded.length > PUSH_MAX_PAYLOAD_BYTES) {
    return JSON.stringify({
      title: payload.title.slice(0, 40),
      body: payload.body.slice(0, 60),
      url: "/admin",
      tag: payload.tag,
    });
  }
  return encoded;
}
