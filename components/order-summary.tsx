"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { PartnerNav } from "@/components/partner-nav";
import { api } from "@/lib/client";
import { isConfirmedLedgerStatus } from "@/lib/deposit";
import { currentMonthSeoul, formatDeliveryDate, formatKRW, formatOrderItemSummary, sortOrderItems } from "@/lib/format";
import { useVisibleRefresh } from "@/lib/visible-refresh";
import type { OrderRecord, SettlementItemRow } from "@/lib/types";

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

  useVisibleRefresh(() => {
    api<{ orders: OrderRecord[] }>("/api/orders")
      .then((data) => setOrders(data.orders))
      .catch(() => undefined);
  });

  const monthOrders = useMemo(
    () =>
      orders
        .filter((order) => isConfirmedLedgerStatus(order.status) && order.deliveryDate.startsWith(month))
        .sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate) || a.createdAt.localeCompare(b.createdAt)),
    [month, orders],
  );

  const itemTotals = useMemo(() => {
    const map = new Map<string, SettlementItemRow>();
    for (const order of monthOrders) {
      for (const item of order.items) {
        const current = map.get(item.menuItemId) ?? {
          menuItemId: item.menuItemId,
          name: item.name,
          category: item.category,
          unit: item.unit,
          quantity: 0,
          lineTotal: 0,
        };
        current.quantity += item.quantity;
        current.lineTotal += item.lineTotal;
        map.set(item.menuItemId, current);
      }
    }
    return sortOrderItems([...map.values()]);
  }, [monthOrders]);

  const monthly = useMemo(() => {
    const rows = monthOrders;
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
  }, [monthOrders]);

  return (
    <main className="mx-auto min-h-dvh w-full max-w-lg px-4 py-5 pb-28">
      <p className="text-xs font-semibold text-[var(--color-amber-dark)]">소진담 서산점</p>
      <h1 className="text-2xl font-bold">월별 합계</h1>
      <p className="mt-1 text-sm text-[var(--color-cocoa)]">입금 확인된 발주만 합계에 들어갑니다. 쿠키는 부가세 0원입니다.</p>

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

      {!loading ? (
        <>
          <section className="card-surface mt-4 p-5">
            <h2 className="text-lg font-bold">품목별 합계</h2>
            {itemTotals.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--color-cocoa)]">이 달에 집계할 품목이 없습니다.</p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--color-line)]">
                {itemTotals.map((item) => (
                  <li key={item.menuItemId} className="flex items-start justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-medium">{item.name}</p>
                      <p className="text-xs text-[var(--color-muted)]">{item.category}</p>
                    </div>
                    <div className="text-right">
                      <p className="tabular font-semibold">
                        {item.quantity}
                        {item.unit}
                      </p>
                      <p className="tabular text-[var(--color-cocoa)]">{formatKRW(item.lineTotal)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card-surface mt-4 p-5">
            <h2 className="text-lg font-bold">일자별 주문 내역</h2>
            {monthOrders.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--color-cocoa)]">이 달에 넣은 발주가 없습니다.</p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--color-line)]">
                {monthOrders.map((order) => (
                  <li key={order.id} className="py-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-medium">{formatDeliveryDate(order.deliveryDate)}</p>
                      <p className="tabular font-bold">{formatKRW(order.grandTotal)}</p>
                    </div>
                    <p className="mt-1 text-sm text-[var(--color-cocoa)]">{formatOrderItemSummary(order.items)}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
      <PartnerNav />
    </main>
  );
}
