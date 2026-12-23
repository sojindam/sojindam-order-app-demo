"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CakeThumb } from "@/components/cake-thumb";
import { PartnerNav } from "@/components/partner-nav";
import { useToast } from "@/components/toast";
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

const FILTERS = [
  { id: "전체", label: "전체" },
  { id: "시그니처 딸기", label: "시그니처 딸기" },
  { id: "프리미엄 홀케이크", label: "프리미엄" },
  { id: "스탠다드 홀케이크", label: "스탠다드" },
  { id: "1호 케이크", label: "1호" },
  { id: "쿠키", label: "쿠키" },
] as const;

export function OrderApp() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const showToast = useToast();
  const editId = searchParams.get("edit");
  const inviteCode = searchParams.get("code");

  const [partner, setPartner] = useState<SessionPartner | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [pastOrders, setPastOrders] = useState<OrderRecord[]>([]);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [deliveryDate, setDeliveryDate] = useState(tomorrowSeoul());
  const [note, setNote] = useState("");
  const [category, setCategory] = useState<string>("전체");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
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

        const [menuData, orderData] = await Promise.all([
          api<{ items: MenuItem[] }>("/api/menu"),
          api<{ orders: OrderRecord[] }>("/api/orders"),
        ]);
        if (cancelled) return;
        setMenu(menuData.items);
        setPastOrders(orderData.orders);

        if (editId) {
          const current = await api<{ order: OrderRecord }>(`/api/orders/${editId}`);
          if (cancelled) return;
          setDeliveryDate(current.order.deliveryDate);
          setNote(current.order.note);
          const nextQty: Record<string, number> = {};
          for (const item of current.order.items) nextQty[item.menuItemId] = item.quantity;
          setQuantities(nextQty);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "불러오지 못했습니다.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    boot();
    return () => {
      cancelled = true;
    };
  }, [editId, inviteCode, router]);

  const totals = useMemo(() => previewTotals(menu, quantities), [menu, quantities]);
  const lastOrder = pastOrders.find((order) => order.status !== "취소") ?? null;
  const filtered = menu.filter((item) => {
    const matchCategory = category === "전체" || item.category === category;
    const matchQuery = item.name.includes(query.trim());
    return matchCategory && matchQuery;
  });
  const selectedCount = totals.cakePans + totals.cookieCount;

  function changeQty(id: string, delta: number) {
    setQuantities((current) => {
      const next = Math.max(0, Math.min(200, (current[id] ?? 0) + delta));
      return { ...current, [id]: next };
    });
  }

  function reorderLast() {
    if (!lastOrder) return;
    const nextQty: Record<string, number> = {};
    for (const item of lastOrder.items) {
      if (menu.some((menuItem) => menuItem.id === item.menuItemId)) {
        nextQty[item.menuItemId] = item.quantity;
      }
    }
    setQuantities(nextQty);
    setNote(lastOrder.note);
    showToast("지난 주문 그대로 담았습니다.");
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
      setCheckoutOpen(false);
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
    showToast("카톡 발주 문구를 복사했습니다.");
    setTimeout(() => setCopied(false), 1800);
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/");
  }

  if (receipt) {
    return (
      <main className="mx-auto min-h-dvh w-full max-w-lg px-4 py-6 pb-28">
        <p className="text-sm font-semibold text-[var(--color-amber-dark)]">발주가 접수되었습니다</p>
        <h1 className="mt-1 text-2xl font-bold">발주 확인서</h1>
        <section className="card-surface mt-4 p-5">
          <p className="text-sm text-[var(--color-cocoa)]">{receipt.partnerName}</p>
          <p className="text-lg font-semibold">{formatDeliveryDate(receipt.deliveryDate)} 납품</p>
          <p className="mt-4 text-xs text-[var(--color-muted)]">케이크는 부가세 별도, 쿠키는 부가세 0원입니다.</p>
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
            <p>
              케이크 {receipt.cakePans}판 · 쿠키 {receipt.cookieCount}개
            </p>
            <p>공급가액 {formatKRW(receipt.supplyAmount)}</p>
            <p>부가세 {formatKRW(receipt.vatAmount)}</p>
            <p className="text-lg font-bold tabular">합계 {formatKRW(receipt.grandTotal)}</p>
          </div>
        </section>
        <button
          type="button"
          onClick={copyKakao}
          className="pressable mt-4 min-h-12 w-full rounded-2xl bg-[var(--color-espresso)] text-base font-semibold text-white"
        >
          {copied ? "복사했습니다" : "카톡 발주 문구 복사"}
        </button>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => router.push("/orders")}
            className="min-h-12 rounded-2xl border border-[var(--color-line)] bg-white font-medium"
          >
            주문내역
          </button>
          <button
            type="button"
            onClick={() => {
              setReceipt(null);
              setQuantities({});
              setNote("");
            }}
            className="pressable min-h-12 rounded-2xl bg-[var(--color-amber)] font-semibold text-white"
          >
            새 발주
          </button>
        </div>
        <PartnerNav />
      </main>
    );
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-lg pb-60">
      <header className="sticky top-0 z-20 border-b border-[var(--color-line)] bg-[var(--color-cream)]/95 px-4 py-3 backdrop-blur safe-top">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[var(--color-amber-dark)]">소진담 서산점</p>
            <h1 className="text-lg font-bold">{partner?.name ?? "발주"}</h1>
          </div>
          <button type="button" onClick={logout} className="min-h-11 rounded-full px-3 text-sm text-[var(--color-cocoa)]">
            나가기
          </button>
        </div>
        <label className="sr-only" htmlFor="menu-search">
          메뉴 검색
        </label>
        <input
          id="menu-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="케이크·쿠키 이름 검색"
          className="mt-3 min-h-12 w-full rounded-2xl border border-[var(--color-line-strong)] bg-white px-4 text-base"
        />
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="메뉴 분류">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={category === item.id}
              onClick={() => setCategory(item.id)}
              className={`min-h-11 shrink-0 rounded-full px-3 text-[13px] font-semibold ${
                category === item.id ? "bg-[var(--color-espresso)] text-white" : "bg-white text-[var(--color-cocoa)]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <main className="px-4 py-4">
        {lastOrder && !editId ? (
          <button
            type="button"
            onClick={reorderLast}
            className="pressable mb-4 flex min-h-12 w-full items-center justify-between rounded-2xl border border-[var(--color-line)] bg-[var(--color-highlight)] px-4 text-left"
          >
            <span>
              <span className="block text-sm font-bold">지난 주문 그대로 다시 담기</span>
              <span className="text-xs text-[var(--color-cocoa)]">
                {formatDeliveryDate(lastOrder.deliveryDate)} · 케이크 {lastOrder.cakePans}판 · 쿠키 {lastOrder.cookieCount}개
              </span>
            </span>
            <span className="text-sm font-semibold text-[var(--color-amber-dark)]">1탭</span>
          </button>
        ) : null}

        {loading ? (
          <ul className="space-y-3">
            {Array.from({ length: 5 }).map((_, index) => (
              <li key={index} className="skeleton h-[92px] rounded-[18px]" />
            ))}
          </ul>
        ) : filtered.length === 0 ? (
          <div className="rounded-[18px] border border-dashed border-[var(--color-line)] bg-white/70 px-5 py-10 text-center">
            <h2 className="text-lg font-semibold">조건에 맞는 메뉴가 없습니다</h2>
            <p className="mt-2 text-sm text-[var(--color-cocoa)]">검색어나 분류를 바꿔 다시 찾아 보세요.</p>
          </div>
        ) : (
          <ul className="space-y-3">
            {filtered.map((item) => {
              const qty = quantities[item.id] ?? 0;
              return (
                <li key={item.id} className="card-surface p-3.5">
                  <div className="flex items-center gap-3">
                    <CakeThumb category={item.category} name={item.name} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-[var(--color-muted)]">{item.category}</p>
                      <h2 className="truncate text-base font-semibold">{item.name}</h2>
                      <p className="tabular text-sm text-[var(--color-cocoa)]">
                        {formatKRW(item.unitPrice)} / {item.unit}
                        {item.vatRate === 0 ? " · 부가세 0원" : " · 부가세 별도"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`${item.name} 수량 줄이기`}
                        onClick={() => changeQty(item.id, -1)}
                        className="pressable flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--color-line)] bg-white text-2xl"
                      >
                        −
                      </button>
                      <span className="w-7 text-center text-lg font-bold tabular">{qty}</span>
                      <button
                        type="button"
                        aria-label={`${item.name} 수량 늘리기`}
                        onClick={() => changeQty(item.id, 1)}
                        className="pressable flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-amber)] text-2xl text-white"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {MENU_CATEGORIES.length > 0 && error && !checkoutOpen ? (
          <p className="mt-3 text-sm text-[var(--color-strawberry)]">{error}</p>
        ) : null}
      </main>

      <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-30 bg-[var(--color-cream)] px-3 pb-2 pt-2">
        <button
          type="button"
          disabled={selectedCount === 0}
          onClick={() => setCheckoutOpen(true)}
          className="pressable mx-auto flex min-h-14 w-full max-w-lg items-center justify-between rounded-[20px] bg-[var(--color-espresso)] px-4 text-white disabled:opacity-50"
        >
          <span className="text-sm font-semibold">
            총 {totals.cakePans}판 / 쿠키 {totals.cookieCount}개
          </span>
          <span className="text-base font-bold tabular">{formatKRW(totals.grandTotal)}</span>
        </button>
      </div>

      {checkoutOpen ? (
        <div className="fixed inset-0 z-50 bg-[rgba(42,29,20,0.36)]" onClick={() => setCheckoutOpen(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkout-title"
            className="sheet-enter absolute inset-x-0 bottom-0 mx-auto max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] border border-[var(--color-line)] bg-[var(--color-paper)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-[var(--color-line)]" />
            <h2 id="checkout-title" className="text-xl font-bold">
              {editId ? "발주 수정" : "발주 확인"}
            </h2>
            <label className="mt-4 block text-sm font-semibold" htmlFor="delivery">
              납품일
            </label>
            <input
              id="delivery"
              type="date"
              value={deliveryDate}
              onChange={(event) => setDeliveryDate(event.target.value)}
              lang="ko"
              className="mt-2 min-h-12 w-full rounded-2xl border border-[var(--color-line-strong)] bg-white px-4 text-base"
            />
            <p className="mt-1 text-sm text-[var(--color-cocoa)]">{formatDeliveryDate(deliveryDate)} 납품</p>
            {isPastCutoff(deliveryDate) ? (
              <p className="mt-2 rounded-2xl bg-[#f8e4d4] px-3 py-2 text-sm text-[var(--color-amber-dark)]">
                전일 18:00 마감이 지났습니다. 테스트·긴급 발주는 계속 넣을 수 있습니다.
              </p>
            ) : (
              <p className="mt-2 text-sm text-[var(--color-muted)]">기본 마감은 납품 전일 18:00입니다.</p>
            )}

            <label className="mt-4 block text-sm font-semibold" htmlFor="note">
              요청사항
            </label>
            <textarea
              id="note"
              value={note}
              onChange={(event) => setNote(event.target.value.slice(0, 200))}
              className="mt-2 min-h-24 w-full rounded-2xl border border-[var(--color-line-strong)] bg-white px-4 py-3 text-base"
              placeholder="예: 오후 2시 이전 납품"
            />

            <div className="mt-4 space-y-1 rounded-2xl bg-white px-4 py-3 text-sm">
              <p>
                케이크 {totals.cakePans}판 · 쿠키 {totals.cookieCount}개
              </p>
              <p>공급가액 {formatKRW(totals.supplyAmount)}</p>
              <p>부가세 {formatKRW(totals.vatAmount)}</p>
              <p className="text-lg font-bold tabular">합계 {formatKRW(totals.grandTotal)}</p>
            </div>
            {error ? <p className="mt-3 text-sm text-[var(--color-strawberry)]">{error}</p> : null}
            <button
              type="button"
              disabled={busy || selectedCount === 0}
              onClick={submitOrder}
              className="pressable mt-4 min-h-12 w-full rounded-2xl bg-[var(--color-amber)] text-base font-semibold text-white disabled:opacity-50"
            >
              {busy ? "저장 중..." : editId ? "발주 수정하기" : "발주 넣기"}
            </button>
          </section>
        </div>
      ) : null}

      <PartnerNav />
    </div>
  );
}
