"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { formatDeliveryDate, formatKRW } from "@/lib/format";
import type { NotificationRecord } from "@/lib/types";

const EVENT_LABEL: Record<NotificationRecord["event"], string> = {
  order_created: "새 발주",
  order_updated: "발주 수정",
  order_confirmed: "입금 확인 완료",
  order_status_changed: "상태 변경",
  order_canceled: "발주 취소",
  deposit_reported: "입금 확인 요청",
};

type LiveStatus = "connecting" | "live" | "reconnecting";

function playChime() {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  const now = ctx.currentTime;
  [784, 988].forEach((freq, index) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + index * 0.12);
    gain.gain.exponentialRampToValueAtTime(0.07, now + index * 0.12 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.12 + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + index * 0.12);
    osc.stop(now + index * 0.12 + 0.3);
  });
  window.setTimeout(() => ctx.close().catch(() => undefined), 800);
}

export function AdminAlerts({
  onLiveEvent,
}: {
  onLiveEvent: (notification: NotificationRecord) => void;
}) {
  const [chimeOn, setChimeOn] = useState(true);
  const [browserOn, setBrowserOn] = useState(false);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [banner, setBanner] = useState<NotificationRecord | null>(null);
  const [liveStatus, setLiveStatus] = useState<LiveStatus>("connecting");
  const chimeRef = useRef(true);
  const onLiveEventRef = useRef(onLiveEvent);

  useEffect(() => {
    chimeRef.current = chimeOn;
  }, [chimeOn]);

  useEffect(() => {
    onLiveEventRef.current = onLiveEvent;
  }, [onLiveEvent]);

  useEffect(() => {
    const stored = window.localStorage.getItem("sojindam_chime");
    const granted = "Notification" in window && Notification.permission === "granted";
    const timer = window.setTimeout(() => {
      if (stored === "0") setChimeOn(false);
      if (granted) setBrowserOn(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    api<{ unread: number; notifications: NotificationRecord[] }>("/api/admin/notifications")
      .then((data) => {
        setUnread(data.unread);
        setItems(data.notifications);
      })
      .catch(() => undefined);

    let source: EventSource | null = null;
    let closed = false;
    let retryTimer: number | undefined;

    const handle = (event: MessageEvent<string>) => {
      const notification = JSON.parse(event.data) as NotificationRecord;
      setBanner(notification);
      setItems((current) => [notification, ...current.filter((item) => item.id !== notification.id)].slice(0, 30));
      setUnread((count) => count + 1);
      onLiveEventRef.current(notification);
      if (chimeRef.current) {
        try {
          playChime();
        } catch {
          // Autoplay may be blocked until the owner interacts with the page.
        }
      }
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(`${EVENT_LABEL[notification.event]} · ${notification.partnerName}`, {
          body: `${formatDeliveryDate(notification.deliveryDate)} · ${notification.itemSummary} · ${formatKRW(notification.grandTotal)}`,
        });
      }
    };

    function connect() {
      if (closed) return;
      setLiveStatus((current) => (current === "live" ? "reconnecting" : current === "connecting" ? "connecting" : "reconnecting"));
      source = new EventSource("/api/admin/events");
      source.addEventListener("ready", () => setLiveStatus("live"));
      source.addEventListener("order_created", handle as EventListener);
      source.addEventListener("order_updated", handle as EventListener);
      source.addEventListener("order_confirmed", handle as EventListener);
      source.addEventListener("order_status_changed", handle as EventListener);
      source.addEventListener("order_canceled", handle as EventListener);
      source.addEventListener("deposit_reported", handle as EventListener);
      source.onerror = () => {
        setLiveStatus("reconnecting");
        source?.close();
        retryTimer = window.setTimeout(connect, 1800);
      };
    }

    connect();

    return () => {
      closed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      source?.close();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function enableBrowserNotifications() {
    if (!("Notification" in window)) return;
    const next = await Notification.requestPermission();
    setBrowserOn(next === "granted");
  }

  async function markAllRead() {
    const data = await api<{ unread: number; notifications: NotificationRecord[] }>("/api/admin/notifications", {
      method: "POST",
      body: JSON.stringify({}),
    });
    setUnread(data.unread);
    setItems(data.notifications);
  }

  const liveLabel =
    liveStatus === "live" ? "실시간 연결됨" : liveStatus === "reconnecting" ? "다시 연결 중" : "연결 중";

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold ${
            liveStatus === "live" ? "bg-[var(--color-highlight)] text-[var(--color-sage)]" : "bg-[var(--color-surface-2)] text-[var(--color-amber-dark)]"
          }`}
        >
          {liveLabel}
        </span>
        <button
          type="button"
          aria-pressed={chimeOn}
          onClick={() => {
            const next = !chimeOn;
            setChimeOn(next);
            window.localStorage.setItem("sojindam_chime", next ? "1" : "0");
            if (next) playChime();
          }}
          className="min-h-11 rounded-full bg-white px-3 text-sm font-medium"
        >
          알림음 {chimeOn ? "ON" : "OFF"}
        </button>
        <button
          type="button"
          onClick={enableBrowserNotifications}
          className="min-h-11 rounded-full bg-white px-3 text-sm font-medium"
        >
          {browserOn ? "브라우저 알림 켜짐" : "브라우저 알림 켜기"}
        </button>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="relative min-h-11 rounded-full bg-white px-3 text-sm font-medium"
        >
          최근 알림
          {unread > 0 ? (
            <span className="absolute -right-1 -top-1 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[var(--color-strawberry)] px-1 text-[11px] font-bold text-white">
              {unread}
            </span>
          ) : null}
        </button>
      </div>

      {banner ? (
        <div className="mt-4 rounded-[18px] border border-[#efc9a4] bg-[#fff4e8] px-4 py-3">
          <p className="text-sm font-semibold text-[var(--color-amber-dark)]">
            {EVENT_LABEL[banner.event]} · {banner.partnerName}
          </p>
          <p className="mt-1 text-sm">
            {formatDeliveryDate(banner.deliveryDate)} · {banner.itemSummary} · {formatKRW(banner.grandTotal)}
          </p>
        </div>
      ) : null}

      {open ? (
        <div className="fixed inset-0 z-50 bg-[rgba(42,29,20,0.32)]" onClick={() => setOpen(false)}>
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="최근 알림"
            className="sheet-enter float-shadow absolute inset-x-0 bottom-0 max-h-[75dvh] overflow-y-auto rounded-t-[28px] border border-[var(--color-line)] bg-[var(--color-paper)] p-4 safe-bottom md:inset-y-0 md:left-auto md:right-0 md:w-[380px] md:rounded-none md:rounded-l-[28px]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-bold">최근 알림</h2>
              <div className="flex gap-2">
                <button type="button" onClick={markAllRead} className="min-h-11 rounded-full bg-white px-3 text-sm font-medium">
                  모두 읽음
                </button>
                <button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-full bg-white px-3 text-sm font-medium">
                  닫기
                </button>
              </div>
            </div>
            {items.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--color-cocoa)]">아직 도착한 발주 알림이 없습니다.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {items.map((item) => (
                  <li key={item.id} className={`rounded-2xl px-3 py-2 text-sm ${item.read ? "bg-white/70" : "bg-white"}`}>
                    <p className="font-semibold">
                      {EVENT_LABEL[item.event]} · {item.partnerName}
                    </p>
                    <p className="text-[var(--color-cocoa)]">
                      {formatDeliveryDate(item.deliveryDate)} · {item.itemSummary} · {formatKRW(item.grandTotal)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      ) : null}
    </>
  );
}
