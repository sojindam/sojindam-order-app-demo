"use client";

import { FormEvent, useEffect, useState } from "react";
import { AdminPushSettings } from "@/components/admin-push-settings";
import { api } from "@/lib/client";
import type { NotificationSettings, WebhookDeliveryLog } from "@/lib/types";

export function AdminNotificationSettings({
  onError,
  onNotice,
}: {
  onError: (value: string) => void;
  onNotice: (value: string) => void;
}) {
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [deliveries, setDeliveries] = useState<WebhookDeliveryLog[]>([]);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [onCreated, setOnCreated] = useState(true);
  const [onUpdated, setOnUpdated] = useState(true);
  const [onCanceled, setOnCanceled] = useState(true);
  const [testResult, setTestResult] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api<{ settings: NotificationSettings; deliveries: WebhookDeliveryLog[] }>(
          "/api/admin/notification-settings",
        );
        if (cancelled) return;
        setSettings(data.settings);
        setDeliveries(data.deliveries);
        setWebhookUrl(data.settings.webhookUrl);
        setOnCreated(data.settings.onCreated);
        setOnUpdated(data.settings.onUpdated);
        setOnCanceled(data.settings.onCanceled);
      } catch (err) {
        if (!cancelled) onError(err instanceof Error ? err.message : "알림 설정을 불러오지 못했습니다.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onError]);

  async function save(event: FormEvent) {
    event.preventDefault();
    onError("");
    try {
      const data = await api<{ settings: NotificationSettings; deliveries: WebhookDeliveryLog[] }>(
        "/api/admin/notification-settings",
        {
          method: "PATCH",
          body: JSON.stringify({
            webhookUrl,
            webhookSecret: webhookSecret || undefined,
            onCreated,
            onUpdated,
            onCanceled,
          }),
        },
      );
      setSettings(data.settings);
      setDeliveries(data.deliveries);
      setWebhookSecret("");
      onNotice("알림 설정을 저장했습니다.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "저장하지 못했습니다.");
    }
  }

  async function sendTest() {
    onError("");
    setTestResult("전송 중...");
    try {
      const data = await api<{ delivery: WebhookDeliveryLog | null; deliveries: WebhookDeliveryLog[] }>(
        "/api/admin/notification-settings/test",
        { method: "POST" },
      );
      setDeliveries(data.deliveries);
      if (!data.delivery) {
        setTestResult("웹훅 URL이 없어 보내지 않았습니다.");
        return;
      }
      setTestResult(
        data.delivery.success
          ? `성공 · HTTP ${data.delivery.httpStatus}`
          : `실패 · ${data.delivery.httpStatus ? `HTTP ${data.delivery.httpStatus}` : data.delivery.error}`,
      );
    } catch (err) {
      setTestResult("");
      onError(err instanceof Error ? err.message : "테스트 알림을 보내지 못했습니다.");
    }
  }

  return (
    <section className="space-y-4">
      <AdminPushSettings onError={onError} onNotice={onNotice} />
      <form onSubmit={save} className="space-y-4 card-surface p-4">
        <div>
          <h2 className="text-lg font-bold">즉시 알림 설정</h2>
          <p className="mt-1 text-sm text-[var(--color-cocoa)]">
            거래처가 발주를 넣거나 수정·취소하면 관리 화면과 웹훅으로 바로 알려 줍니다.
          </p>
        </div>
        <label className="block text-sm font-semibold">
          웹훅 URL
          <input
            value={webhookUrl}
            onChange={(event) => setWebhookUrl(event.target.value)}
            placeholder="https://"
            className="mt-2 min-h-12 w-full rounded-2xl border border-[var(--color-line-strong)] bg-white px-3 text-base"
          />
        </label>
        <label className="block text-sm font-semibold">
          웹훅 시크릿 {settings?.webhookSecretSet ? "(설정됨)" : "(선택)"}
          <input
            value={webhookSecret}
            onChange={(event) => setWebhookSecret(event.target.value)}
            placeholder={settings?.webhookSecretSet ? "바꾸려면 새 시크릿 입력" : "선택 입력"}
            className="mt-2 min-h-12 w-full rounded-2xl border border-[var(--color-line-strong)] bg-white px-3 text-base"
          />
        </label>
        <div className="space-y-2 text-sm">
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={onCreated} onChange={(event) => setOnCreated(event.target.checked)} />
            새 발주 접수
          </label>
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={onUpdated} onChange={(event) => setOnUpdated(event.target.checked)} />
            발주 수정
          </label>
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={onCanceled} onChange={(event) => setOnCanceled(event.target.checked)} />
            발주 취소
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="min-h-12 rounded-2xl bg-[var(--color-espresso)] px-4 font-semibold text-white">
            설정 저장
          </button>
          <button
            type="button"
            onClick={sendTest}
            className="min-h-12 rounded-2xl bg-[var(--color-amber)] px-4 font-semibold text-white"
          >
            테스트 알림 보내기
          </button>
        </div>
        {testResult ? <p className="text-sm font-medium">{testResult}</p> : null}
      </form>

      <div className="card-surface bg-white p-4">
        <h3 className="font-bold">최근 웹훅 전송 기록</h3>
        {deliveries.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--color-cocoa)]">아직 전송 기록이 없습니다.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {deliveries.map((item) => (
              <li key={item.id} className="rounded-2xl bg-[var(--color-paper)] px-3 py-2">
                <p className="font-medium">
                  {item.event} · {item.success ? "성공" : "실패"}
                  {item.httpStatus ? ` · HTTP ${item.httpStatus}` : ""}
                </p>
                <p className="text-[var(--color-cocoa)]">{item.createdAt}</p>
                {item.error ? <p className="text-[var(--color-strawberry)]">{item.error}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
