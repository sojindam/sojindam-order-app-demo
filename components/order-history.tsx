"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PartnerNav } from "@/components/partner-nav";
import { useToast } from "@/components/toast";
import { api } from "@/lib/client";
import { formatDeliveryDate, formatKRW } from "@/lib/format";
import { formatKakaoOrder } from "@/lib/kakao";
import type { OrderRecord } from "@/lib/types";

export function OrderHistory() {
  const router = useRouter();
  const showToast = useToast();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState("");
  const [pendingCancelId, setPendingCancelId] = useState("");
  const [cancelingId, setCancelingId] = useState("");
  const [pendingDeleteId, setPendingDeleteId] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const confirmRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (pendingCancelId || pendingDeleteId) confirmRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [pendingCancelId, pendingDeleteId]);

  async function load() {
    try {
      const session = await api<{ session: { role: string } | null }>("/api/auth/session");
      if (session.session?.role !== "partner") {
        router.replace("/");
        return;
      }
      const data = await api<{ orders: OrderRecord[] }>("/api/orders");
      setOrders(data.orders);
    } catch (err) {
      setError(err instanceof Error ? err.message : "내역을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const session = await api<{ session: { role: string } | null }>("/api/auth/session");
        if (cancelled) return;
        if (session.session?.role !== "partner") {
          router.replace("/");
          return;
        }
        const data = await api<{ orders: OrderRecord[] }>("/api/orders");
        if (!cancelled) setOrders(data.orders);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "내역을 불러오지 못했습니다.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function cancelOrder(id: string) {
    setCancelingId(id);
    setError("");
    try {
      const result = await api<{ order: OrderRecord }>(`/api/orders/${id}`, { method: "DELETE", cache: "no-store" });
      setOrders((current) => current.map((order) => (order.id === id ? result.order : order)));
      setPendingCancelId("");
      showToast("발주를 취소했습니다.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "취소하지 못했습니다.");
    } finally {
      setCancelingId("");
    }
  }

  async function deleteCanceled(id: string) {
    setDeletingId(id);
    setError("");
    try {
      await api(`/api/orders/${id}?permanent=1`, { method: "DELETE", cache: "no-store" });
      setOrders((current) => current.filter((order) => order.id !== id));
      setPendingDeleteId("");
      showToast("취소된 발주를 삭제했습니다.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "삭제하지 못했습니다.");
    } finally {
      setDeletingId("");
    }
  }

  async function copyKakao(order: OrderRecord) {
    await navigator.clipboard.writeText(formatKakaoOrder(order));
    setCopiedId(order.id);
    showToast("카톡 문구를 복사했습니다.");
    setTimeout(() => setCopiedId(""), 1600);
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-lg px-4 py-5 pb-28">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold text-[var(--color-amber-dark)]">소진담 서산점</p>
          <h1 className="text-2xl font-bold">주문내역</h1>
        </div>
        <Link href="/order" className="inline-flex min-h-11 items-center rounded-full bg-[var(--color-amber)] px-4 text-sm font-semibold text-white">
          새 발주
        </Link>
      </div>

      {error ? <p className="mt-3 text-sm text-[var(--color-strawberry)]">{error}</p> : null}

      {loading ? (
        <ul className="mt-5 space-y-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <li key={index} className="skeleton h-32 rounded-[18px]" />
          ))}
        </ul>
      ) : orders.length === 0 ? (
        <div className="mt-8 rounded-[18px] border border-dashed border-[var(--color-line)] bg-white/70 px-5 py-12 text-center">
          <h2 className="text-lg font-semibold">아직 넣은 발주가 없어요</h2>
          <p className="mt-2 text-sm text-[var(--color-cocoa)]">내일 납품분을 지금 넣어 두면 제과실이 바로 준비합니다.</p>
        </div>
      ) : (
        <ul className="mt-5 space-y-3">
          {orders.map((order) => (
            <li key={order.id} className={`card-surface p-4 ${order.status === "취소" ? "opacity-70" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{formatDeliveryDate(order.deliveryDate)}</p>
                  <p className="text-sm text-[var(--color-cocoa)]">
                    케이크 {order.cakePans}판 · 쿠키 {order.cookieCount}개
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    order.status === "취소" ? "bg-[#f8e4e4] text-[var(--color-strawberry)]" : "bg-white"
                  }`}
                >
                  {order.status}
                </span>
              </div>
              <ul className="mt-3 divide-y divide-[var(--color-line)] border-y border-[var(--color-line)]">
                {order.items.map((item) => (
                  <li key={`${order.id}-${item.menuItemId}`} className="flex items-start justify-between gap-3 py-2 text-sm">
                    <div>
                      <p className="font-medium">{item.name}</p>
                      <p className="text-xs text-[var(--color-muted)]">
                        {item.category} · {item.quantity}
                        {item.unit}
                      </p>
                    </div>
                    <p className="tabular text-[var(--color-cocoa)]">{formatKRW(item.lineTotal)}</p>
                  </li>
                ))}
              </ul>
              {order.note ? (
                <p className="mt-2 rounded-2xl bg-[var(--color-highlight)] px-3 py-2 text-sm text-[var(--color-cocoa)]">
                  요청사항: {order.note}
                </p>
              ) : null}
              <dl className="mt-3 space-y-1 text-sm">
                <div className="flex justify-between text-[var(--color-cocoa)]">
                  <dt>공급가액</dt>
                  <dd className="tabular">{formatKRW(order.supplyAmount)}</dd>
                </div>
                <div className="flex justify-between text-[var(--color-cocoa)]">
                  <dt>부가세</dt>
                  <dd className="tabular">{formatKRW(order.vatAmount)}</dd>
                </div>
                <div className="flex justify-between font-bold">
                  <dt>합계</dt>
                  <dd className="tabular">{formatKRW(order.grandTotal)}</dd>
                </div>
              </dl>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => copyKakao(order)}
                  className="min-h-11 rounded-2xl bg-[var(--color-espresso)] px-3 text-sm font-medium text-white"
                >
                  {copiedId === order.id ? "복사됨" : "카톡 문구 복사"}
                </button>
                {order.status === "접수됨" ? (
                  <Link
                    href={`/order?edit=${order.id}`}
                    className="inline-flex min-h-11 items-center rounded-2xl border border-[var(--color-line)] bg-white px-3 text-sm font-medium"
                  >
                    수정
                  </Link>
                ) : null}
                {order.status === "접수됨" || order.status === "확인완료" ? (
                  <button
                    type="button"
                    disabled={cancelingId === order.id}
                    onClick={() => setPendingCancelId(order.id)}
                    className="min-h-11 rounded-2xl border border-[var(--color-strawberry)] px-3 text-sm font-semibold text-[var(--color-strawberry)] disabled:opacity-60"
                  >
                    발주 취소
                  </button>
                ) : null}
                {order.status === "취소" ? (
                  <button
                    type="button"
                    disabled={deletingId === order.id}
                    onClick={() => setPendingDeleteId(order.id)}
                    className="min-h-11 rounded-2xl border border-[var(--color-strawberry)] px-3 text-sm font-semibold text-[var(--color-strawberry)] disabled:opacity-60"
                  >
                    삭제
                  </button>
                ) : null}
              </div>
              {pendingCancelId === order.id && (order.status === "접수됨" || order.status === "확인완료") ? (
                <div ref={confirmRef} className="mt-3 rounded-2xl bg-[var(--color-highlight)] p-3">
                  <p className="text-sm font-semibold">이 발주를 취소할까요?</p>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={cancelingId === order.id}
                      onClick={() => setPendingCancelId("")}
                      className="min-h-11 flex-1 rounded-2xl bg-white text-sm font-semibold disabled:opacity-60"
                    >
                      닫기
                    </button>
                    <button
                      type="button"
                      disabled={cancelingId === order.id}
                      onClick={() => cancelOrder(order.id)}
                      className="min-h-11 flex-1 rounded-2xl bg-[var(--color-strawberry)] text-sm font-semibold text-white disabled:opacity-60"
                    >
                      {cancelingId === order.id ? "취소 중..." : "취소 확정"}
                    </button>
                  </div>
                </div>
              ) : null}
              {pendingDeleteId === order.id && order.status === "취소" ? (
                <div ref={confirmRef} className="mt-3 rounded-2xl bg-[var(--color-highlight)] p-3">
                  <p className="text-sm font-semibold">취소된 발주를 완전히 삭제할까요?</p>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={deletingId === order.id}
                      onClick={() => setPendingDeleteId("")}
                      className="min-h-11 flex-1 rounded-2xl bg-white text-sm font-semibold disabled:opacity-60"
                    >
                      닫기
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === order.id}
                      onClick={() => deleteCanceled(order.id)}
                      className="min-h-11 flex-1 rounded-2xl bg-[var(--color-strawberry)] text-sm font-semibold text-white disabled:opacity-60"
                    >
                      {deletingId === order.id ? "삭제 중..." : "삭제 확정"}
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <PartnerNav />
    </main>
  );
}
