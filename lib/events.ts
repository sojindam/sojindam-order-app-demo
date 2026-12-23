import "server-only";
import type { NotificationRecord } from "@/lib/types";

type Listener = (notification: NotificationRecord) => void;

const globalForEvents = globalThis as unknown as {
  sojindamAdminListeners?: Set<Listener>;
};

function listeners() {
  if (!globalForEvents.sojindamAdminListeners) {
    globalForEvents.sojindamAdminListeners = new Set();
  }
  return globalForEvents.sojindamAdminListeners;
}

export function subscribeAdminEvents(listener: Listener) {
  listeners().add(listener);
  return () => {
    listeners().delete(listener);
  };
}

export function publishAdminEvent(notification: NotificationRecord) {
  for (const listener of listeners()) {
    try {
      listener(notification);
    } catch {
      // Keep broadcasting even if one SSE client fails.
    }
  }
}
