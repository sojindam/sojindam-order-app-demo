import "server-only";
import webpush from "web-push";
import {
  countPushSubscriptions,
  deletePushSubscription,
  listPushSubscriptions,
  markPushSubscriptionError,
  markPushSubscriptionSeen,
  getNotificationSettings,
} from "@/lib/db";
import {
  buildOrderPushPayload,
  encodePushPayload,
  PUSH_TTL_SECONDS,
  readVapidConfig,
  shouldRemovePushSubscription,
  VAPID_UNCONFIGURED_MESSAGE,
} from "@/lib/push-policy";
import type { OrderNotifyEvent, OrderRecord } from "@/lib/types";

export type PushSendResult = {
  configured: boolean;
  sent: number;
  failed: number;
  removed: number;
  message?: string;
};

function vapid() {
  return readVapidConfig();
}

export function getPushPublicConfig() {
  const config = vapid();
  return {
    configured: config.configured,
    publicKey: config.configured ? config.publicKey : null,
  };
}

function applyVapid() {
  const config = vapid();
  if (!config.configured || !config.publicKey || !config.privateKey || !config.subject) {
    return false;
  }
  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
  return true;
}

function statusCodeOf(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const code = (error as { statusCode?: unknown }).statusCode;
  return typeof code === "number" ? code : undefined;
}

export async function sendPushToOwners(payload: {
  title: string;
  body: string;
  url: string;
  tag: string;
}): Promise<PushSendResult> {
  if (!applyVapid()) {
    return { configured: false, sent: 0, failed: 0, removed: 0, message: VAPID_UNCONFIGURED_MESSAGE };
  }

  const subscriptions = await listPushSubscriptions();
  const body = encodePushPayload(payload);
  let sent = 0;
  let failed = 0;
  let removed = 0;

  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          body,
          { TTL: PUSH_TTL_SECONDS },
        );
        sent += 1;
        await markPushSubscriptionSeen(subscription.endpoint);
      } catch (error) {
        failed += 1;
        const statusCode = statusCodeOf(error);
        if (shouldRemovePushSubscription(statusCode)) {
          await deletePushSubscription(subscription.endpoint);
          removed += 1;
          return;
        }
        await markPushSubscriptionError(subscription.endpoint);
      }
    }),
  );

  return { configured: true, sent, failed, removed };
}

function eventEnabled(
  event: OrderNotifyEvent,
  settings: Awaited<ReturnType<typeof getNotificationSettings>>,
) {
  if (event === "order_created") return settings.onCreated;
  if (
    event === "order_updated" ||
    event === "order_confirmed" ||
    event === "order_status_changed" ||
    event === "deposit_reported"
  ) {
    return settings.onUpdated;
  }
  return settings.onCanceled;
}

export async function sendOrderPush(event: OrderNotifyEvent, order: OrderRecord): Promise<void> {
  const settings = await getNotificationSettings();
  if (!eventEnabled(event, settings)) return;
  if (!vapid().configured) return;
  if ((await countPushSubscriptions()) === 0) return;

  await sendPushToOwners(
    buildOrderPushPayload({
      event,
      partnerName: order.partnerName,
      deliveryDate: order.deliveryDate,
      items: order.items.map((item) => ({ name: item.name, quantity: item.quantity, unit: item.unit })),
      grandTotal: order.grandTotal,
    }),
  );
}
