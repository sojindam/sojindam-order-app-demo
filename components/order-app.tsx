"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import {
  formatDeliveryDate,
  formatKRW,
  isPastCutoff,
  tomorrowSeoul,
} from "@/lib/format";
import { formatKakaoOrder } from "@/lib/kakao";
import { previewTotals } from "@/lib/pricing";
import { MENU_CATEGORIES } from "@/lib/seed";
import type { MenuItem, OrderRecord } from "@/lib/types";

type SessionPartner = { id: string; name: string };

export function OrderApp() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");
  const inviteCode = searchParams.get("code");

  const [partner, setPartner] = useState<SessionPartner | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [deliveryDate, setDeliveryDate] = useState(tomorrowSeoul());
  const [note, setNote] = useState("");
  const [category, setCategory] = useState<string>("전체");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<OrderRecord | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      try {
        if (inviteCode) {
          await api("/api/auth/partner", {
            method: "POST",
            body: JSON.stringify({ code: inviteCode }),
          });
          router.replace(editId ? `/order?edit=${editId}` : "/order");
        }

        const session = await api<{ session: { role: string; partner?: SessionPartner } | null }>(
          "/api/auth/session",
        );
        if (!session.session || session.session.role !== "partner" || !session.session.partner) {
          router.replace("/");
          return;
        }
        if (cancelled) return;
        setPartner(session.session.partner);

        const menuData = await api<{ items: MenuItem[] }>("/api/menu");
        if (cancelled) return;
        setMenu(menuData.items);

        if (editId) {
          const orderData = await api<{ order: OrderRecord }>(`/api/orders/${editId}`);
          if (cancelled) return;
          setDeliveryDate(orderData.order.deliveryDate);
          setNote(orderData.order.note);
          const nextQty: Record<string, number> = {};
          for (const item of orderData.order.items) nextQty[item.menuItemId] = item.quantity;
          setQuantities(nextQty);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "불러오지 못했습니다.");
      }
    }

    boot();
    return () => {
      cancelled = true;
    };
  }, [editId, inviteCode, router]);

  const totals = useMemo(() => previewTotals(menu, quantities), [menu, quantities]);
  const filtered = menu.filter((item) => {
    const matchCategory = category === "전체" || item.category === category;
    const matchQuery = item.name.includes(query.trim());
    return matchCategory && matchQuery;
  });

  function changeQty(id: string, delta: number) {
    setQuantities((current) => {
      const next = Math.max(0, Math.min(200, (current[id] ?? 0) + delta));
      return { ...current, [id]: next };
    });
  }

  async function submitOrder() {
    setBusy(true);
    setError("");
    try {
      const items = Object.entries(quantities)
        .filter(([, quantity]) => quantity > 0)
        .map(([menuItemId, quantity]) => ({ menuItemId, quantity }));
      const payload = { deliveryDate, note, items };
      const data = editId
        ? await api<{ order: OrderRecord }>(`/api/orders/${editId}`, {
            method: "PATCH",
            body: JSON.stringify(payload),
          })
        : await api<{ order: OrderRecord }>("/api/orders", {
            method: "POST",
            body: JSON.stringify(payload),
          });
      setReceipt(data.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : "발주에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function copyKakao() {
    if (!receipt) return;
    await navigator.clipboard.writeText(formatKakaoOrder(receipt));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/");
  }

  if (receipt) {
    return (
      <main className="mx-auto min-h-dvh w-full max-w-lg px-4 py-6 safe-bottom">
        <p className="text-sm font-medium text-[var(--color-amber-dark)]">발주가 접수되었습니다</p>
        <h1 className="mt-1 text-2xl font-bold">발주 확인서</h1>
        <section className="mt-4 rounded-[24px] border border-[var(--color-line)] bg-[var(--color-paper)] p-5">
          <p className="text-sm text-[var(--color-cocoa)]">{receipt.partnerName}</p>
          <p className="text-lg font-semibold">{formatDeliveryDate(receipt.deliveryDate)} 납품</p>
          <p className="mt-4 text-xs text-[var(--color-muted)]">품목 금액은 부가세 포함입니다. 쿠키는 부가세가 없습니다.</p>
          <ul className="mt-2 space-y-2">
            {receipt.items.map((item) => (
              <li key={item.menuItemId} className="flex items-center justify-between text-sm">
                <span>
                  {item.name} {item.quantity}
                  {item.unit}
                </span>
                <span className="tabular">{formatKRW(item.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 space-y-1 border-t border-[var(--color-line)] pt-3 text-sm">
            <p>케이크 {receipt.cakePans}판 · 쿠키 {receipt.cookieCount}개</p>
            <p>공급가액 {formatKRW(receipt.supplyAmount)}</p>
            <p>부가세 {formatKRW(receipt.vatAmount)}</p>
            <p className="text-lg font-bold">합계 {formatKRW(receipt.grandTotal)}</p>
          </div>
        </section>
        <button
          type="button"
          onClick={copyKakao}
          className="mt-4 min-h-12 w-full rounded-2xl bg-[var(--color-espresso)] text-base font-semibold text-white"
        >
          {copied ? "복사했습니다" : "카톡 발주 문구 복사"}
        </button>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Link href="/orders" className="inline-flex min-h-12 items-center justify-center rounded-2xl border border-[var(--color-line)] bg-white font-medium">
            내 발주 내역
          </Link>
          <button
            type="button"
            onClick={() => {
              setReceipt(null);
              setQuantities({});
              setNote("");
            }}
            className="min-h-12 rounded-2xl bg-[var(--color-amber)] font-semibold text-white"
          >
            새 발주
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-lg pb-40">
      <header className="sticky top-0 z-20 border-b border-[var(--color-line)] bg-[#f7f0e6]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[var(--color-amber-dark)]">소진담 서산점</p>
            <h1 className="text-lg font-bold">{partner?.name ?? "발주"}</h1>
          </div>
          <div className="flex gap-2">
            <Link href="/orders" className="inline-flex min-h-11 items-center rounded-full bg-white px-3 text-sm font-medium">
              내역
            </Link>
            <button type="button" onClick={logout} className="min-h-11 rounded-full px-3 text-sm text-[var(--color-cocoa)]">
              나가기
            </button>
          </div>
        </div>
      </header>

      <main className="px-4 py-4">
        <label className="block text-sm font-semibold" htmlFor="delivery">
          납품일
        </label>
        <input
          id="delivery"
          type="date"
          value={deliveryDate}
          onChange={(event) => setDeliveryDate(event.target.value)}
          lang="ko"
          className="mt-2 min-h-12 w-full rounded-2xl border border-[var(--color-line)] bg-white px-4 text-base"
        />
        <p className="mt-1 text-sm text-[var(--color-cocoa)]">{formatDeliveryDate(deliveryDate)} 납품</p>
        {isPastCutoff(deliveryDate) ? (
          <p className="mt-2 rounded-2xl bg-[#f8e4d4] px-3 py-2 text-sm text-[var(--color-amber-dark)]">
            전일 18:00 마감이 지났습니다. 테스트·긴급 발주는 계속 넣을 수 있습니다.
          </p>
        ) : (
          <p className="mt-2 text-sm text-[var(--color-muted)]">기본 마감은 납품 전일 18:00입니다.</p>
        )}

        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="케이크 이름 검색"
          className="mt-4 min-h-12 w-full rounded-2xl border border-[var(--color-line)] bg-white px-4 text-base"
        />

        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {["전체", ...MENU_CATEGORIES].map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCategory(item)}
              className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-medium ${
                category === item ? "bg-[var(--color-espresso)] text-white" : "bg-white text-[var(--color-cocoa)]"
              }`}
            >
              {item}
            </button>
          ))}
        </div>

        <ul className="mt-4 space-y-3">
          {filtered.map((item) => {
            const qty = quantities[item.id] ?? 0;
            return (
              <li key={item.id} className="rounded-[22px] border border-[var(--color-line)] bg-[var(--color-paper)] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-[var(--color-muted)]">{item.category}</p>
                    <h2 className="text-lg font-semibold">{item.name}</h2>
                    <p className="tabular text-sm text-[var(--color-cocoa)]">
                      {formatKRW(item.unitPrice)} / {item.unit}
                      {item.vatRate === 0 ? " · 부가세 없음" : " · 부가세 별도"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`${item.name} 수량 줄이기`}
                      onClick={() => changeQty(item.id, -1)}
                      className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-2xl"
                    >
                      −
                    </button>
                    <span className="w-8 text-center text-lg font-bold tabular">{qty}</span>
                    <button
                      type="button"
                      aria-label={`${item.name} 수량 늘리기`}
                      onClick={() => changeQty(item.id, 1)}
                      className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-amber)] text-2xl text-white"
                    >
                      +
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        <label className="mt-5 block text-sm font-semibold" htmlFor="note">
          요청사항
        </label>
        <textarea
          id="note"
          value={note}
          onChange={(event) => setNote(event.target.value.slice(0, 200))}
          className="mt-2 min-h-24 w-full rounded-2xl border border-[var(--color-line)] bg-white px-4 py-3 text-base"
          placeholder="예: 오후 2시 이전 납품"
        />
        {error ? <p className="mt-3 text-sm text-[var(--color-strawberry)]">{error}</p> : null}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--color-line)] bg-[#fffbf6]/95 px-4 pt-3 safe-bottom backdrop-blur">
        <div className="mx-auto max-w-lg">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">
                케이크 {totals.cakePans}판 · 쿠키 {totals.cookieCount}개
              </p>
              <p className="text-xs text-[var(--color-cocoa)]">
                공급가 {formatKRW(totals.supplyAmount)} · 부가세 {formatKRW(totals.vatAmount)}
              </p>
            </div>
            <p className="text-lg font-bold tabular">{formatKRW(totals.grandTotal)}</p>
          </div>
          <button
            type="button"
            disabled={busy || totals.cakePans + totals.cookieCount === 0}
            onClick={submitOrder}
            className="mt-3 min-h-12 w-full rounded-2xl bg-[var(--color-amber)] text-base font-semibold text-white disabled:opacity-50"
          >
            {busy ? "저장 중..." : editId ? "발주 수정하기" : "발주 넣기"}
          </button>
        </div>
      </div>
    </div>
  );
}
