"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type PushConfig = {
  configured: boolean;
  publicKey: string | null;
  subscriptionCount: number;
  message?: string | null;
};

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

function isIos() {
  return /iPhone|iPad|iPod/i.test(window.navigator.userAgent);
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export function AdminPushSettings({
  onError,
  onNotice,
}: {
  onError: (value: string) => void;
  onNotice: (value: string) => void;
}) {
  const [config, setConfig] = useState<PushConfig | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  const [standalone, setStandalone] = useState(true);
  const [ios, setIos] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localEnabled, setLocalEnabled] = useState(false);

  async function loadConfig() {
    const data = await api<PushConfig>("/api/admin/push/config");
    setConfig(data);
    return data;
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api<PushConfig>("/api/admin/push/config");
        if (cancelled) return;
        setConfig(data);
        setStandalone(isStandalone());
        setIos(isIos());
        if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
          setPermission("unsupported");
          return;
        }
        setPermission(Notification.permission);
        const registration = await navigator.serviceWorker.ready;
        const existing = await registration.pushManager.getSubscription();
        if (!cancelled) setLocalEnabled(Boolean(existing) && Notification.permission === "granted");
      } catch (err) {
        if (!cancelled) onError(err instanceof Error ? err.message : "푸시 설정을 불러오지 못했습니다.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onError]);

  const statusLabel = !config
    ? "확인 중"
    : !config.configured
      ? "서버 키 미설정"
      : localEnabled
        ? "켜짐"
        : "꺼짐";

  async function enablePush() {
    onError("");
    setBusy(true);
    try {
      const latest = await loadConfig();
      if (!latest.configured || !latest.publicKey) {
        onError(latest.message || "서버 푸시 키가 아직 설정되지 않았습니다.");
        return;
      }
      if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        onError("이 브라우저는 푸시 알림을 지원하지 않습니다.");
        return;
      }
      const permissionResult = await Notification.requestPermission();
      setPermission(permissionResult);
      if (permissionResult !== "granted") {
        onError("알림 권한이 허용되지 않았습니다.");
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(latest.publicKey),
        }));
      const json = subscription.toJSON();
      await api("/api/admin/push/subscribe", {
        method: "POST",
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: json.keys,
        }),
      });
      setLocalEnabled(true);
      await loadConfig();
      onNotice("이 폰의 푸시 알림을 켰습니다.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "푸시 알림을 켜지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function disablePush() {
    onError("");
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      if (existing) {
        await api("/api/admin/push/subscribe", {
          method: "DELETE",
          body: JSON.stringify({ endpoint: existing.endpoint }),
        });
        await existing.unsubscribe();
      }
      setLocalEnabled(false);
      await loadConfig();
      onNotice("이 폰의 푸시 알림을 껐습니다.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "푸시 알림을 끄지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    onError("");
    setBusy(true);
    try {
      const result = await api<{ sent: number; failed: number; removed: number }>("/api/admin/push/test", {
        method: "POST",
      });
      onNotice(`테스트 푸시 · 성공 ${result.sent} · 실패 ${result.failed} · 만료 삭제 ${result.removed}`);
      await loadConfig();
    } catch (err) {
      onError(err instanceof Error ? err.message : "테스트 푸시를 보내지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card-surface space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">소진담 앱 푸시 알림 (아이폰)</h2>
          <p className="mt-1 text-sm text-[var(--color-cocoa)]">
            홈 화면에 추가한 소진담 앱에서 켜 두면, 거래처 발주가 들어올 때 잠금화면으로 알려 줍니다.
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            statusLabel === "켜짐"
              ? "bg-[#e7f0e2] text-[var(--color-sage)]"
              : statusLabel === "서버 키 미설정"
                ? "bg-[var(--color-highlight)] text-[var(--color-amber-dark)]"
                : "bg-[var(--color-surface-2)] text-[var(--color-cocoa)]"
          }`}
        >
          {statusLabel}
        </span>
      </div>

      <p className="text-sm text-[var(--color-cocoa)]">
        등록된 기기 {config?.subscriptionCount ?? 0}대
        {permission === "denied" ? " · 이 브라우저는 알림이 차단되어 있습니다." : ""}
      </p>

      {!config?.configured ? (
        <p className="rounded-2xl bg-[var(--color-highlight)] px-3 py-2 text-sm text-[var(--color-amber-dark)]">
          서버 푸시 키가 아직 설정되지 않았습니다. Render에 VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT를 넣은 뒤 다시 시도해 주세요.
        </p>
      ) : null}

      {ios && !standalone ? (
        <p className="rounded-2xl bg-[var(--color-surface-2)] px-3 py-2 text-sm text-[var(--color-cocoa)]">
          아이폰에서는 Safari 공유 버튼(↑) → 홈 화면에 추가한 뒤, 홈 화면의 소진담 앱을 열어 켜야 알림이 옵니다.
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || !config?.configured}
          onClick={() => void enablePush()}
          className="min-h-12 rounded-2xl bg-[var(--color-espresso)] px-4 text-sm font-semibold text-white disabled:opacity-60"
        >
          이 폰 푸시 알림 켜기
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void disablePush()}
          className="min-h-12 rounded-2xl border border-[var(--color-line-strong)] bg-white px-4 text-sm font-semibold disabled:opacity-60"
        >
          알림 끄기
        </button>
        <button
          type="button"
          disabled={busy || !config?.configured}
          onClick={() => void sendTest()}
          className="min-h-12 rounded-2xl bg-[var(--color-amber)] px-4 text-sm font-semibold text-white disabled:opacity-60"
        >
          테스트 푸시 보내기
        </button>
      </div>
    </section>
  );
}
