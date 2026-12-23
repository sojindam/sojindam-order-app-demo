"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { PartnerNav } from "@/components/partner-nav";
import { api } from "@/lib/client";
import { currentMonthSeoul, formatKRW } from "@/lib/format";
import type { OrderRecord } from "@/lib/types";

export function OrderSummary() {
  const router = useRouter();
  const [month, setMonth] = useState(currentMonthSeoul());
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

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
        if (!cancelled) setError(err instanceof Error ? err.message : "합계를 불러오지 못했습니다.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const monthly = useMemo(() => {
    const rows = orders.filter((order) => order.status !== "취소" && order.deliveryDate.startsWith(month));
    return rows.reduce(
      (acc, order) => {
        acc.orderCount += 1;
        acc.cakePans += order.cakePans;
        acc.cookieCount += order.cookieCount;
        acc.supplyAmount += order.supplyAmount;
        acc.vatAmount += order.vatAmount;
        acc.grandTotal += order.grandTotal;
        return acc;
      },
      { orderCount: 0, cakePans: 0, cookieCount: 0, supplyAmount: 0, vatAmount: 0, grandTotal: 0 },
    );
  }, [month, orders]);

  return (
    <main className="mx-auto min-h-dvh w-full max-w-lg px-4 py-5 pb-28">
      <p className="text-xs font-semibold text-[var(--color-amber-dark)]">소진담 서산점</p>
      <h1 className="text-2xl font-bold">월별 합계</h1>
      <p className="mt-1 text-sm text-[var(--color-cocoa)]">취소된 발주는 합계에서 빠집니다. 쿠키는 부가세 0원입니다.</p>

      <label className="mt-4 block text-sm font-semibold">
        정산 월
        <input
          type="month"
          value={month}
          onChange={(event) => setMonth(event.target.value)}
          lang="ko"
          className="mt-2 block min-h-12 w-full rounded-2xl border border-[var(--color-line-strong)] bg-white px-4"
        />
      </label>

      {error ? <p className="mt-3 text-sm text-[var(--color-strawberry)]">{error}</p> : null}

      {loading ? (
        <div className="skeleton mt-5 h-48 rounded-[18px]" />
      ) : (
        <section className="card-surface mt-5 p-5">
          <p className="text-sm text-[var(--color-cocoa)]">{monthly.orderCount}건</p>
          <p className="mt-1 text-lg font-bold">
            케이크 {monthly.cakePans}판 · 쿠키 {monthly.cookieCount}개
          </p>
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <dt>공급가액</dt>
              <dd className="tabular">{formatKRW(monthly.supplyAmount)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>부가세</dt>
              <dd className="tabular">{formatKRW(monthly.vatAmount)}</dd>
            </div>
            <div className="flex justify-between text-base font-bold">
              <dt>합계</dt>
              <dd className="tabular">{formatKRW(monthly.grandTotal)}</dd>
            </div>
          </dl>
        </section>
      )}
      <PartnerNav />
    </main>
  );
}
