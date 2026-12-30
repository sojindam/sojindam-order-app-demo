"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CakeThumb } from "@/components/cake-thumb";
import { DepositPanel, DepositStatusBadge } from "@/components/deposit-panel";
import { OPEN_CHECKOUT_EVENT, PartnerNav } from "@/components/partner-nav";
import { useToast } from "@/components/toast";
import { api } from "@/lib/client";
import { isPartnerCancelable, isPartnerEditable } from "@/lib/deposit";
import { useVisibleRefresh } from "@/lib/visible-refresh";
import {
  DEFAULT_ORDER_CUTOFF,
  formatCutoffLabel,
  formatDeliveryDate,
  addDays,
  formatKRW,
  isPastCutoff,
  todaySeoul,
  tomorrowSeoul,
} from "@/lib/format";
import { formatKakaoOrder } from "@/lib/kakao";
import { previewTotals } from "@/lib/pricing";
import { MENU_CATEGORIES } from "@/lib/seed";
import type { DepositSettings, MenuItem, OrderRecord } from "@/lib/types";

const EMPTY_DEPOSIT: DepositSettings = { bankName: "", accountNumber: "", accountHolder: "", guideNote: "" };

type SessionPartner = { id: string; name: string };

const FILTERS = [
  { id: "전체", label: "전체" },
  ...MENU_CATEGORIES.map((category) => ({ id: category, label: category })),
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
  const today = todaySeoul();
  const earliestDeliveryDate = tomorrowSeoul();
  const [deliveryDate, setDeliveryDate] = useState(earliestDeliveryDate);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(editId);
  const [category, setCategory] = useState<string>("전체");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [receipt, setReceipt] = useState<OrderRecord | null>(null);
  const [confirmReceiptCancel, setConfirmReceiptCancel] = useState(false);
  const [cancelingReceipt, setCancelingReceipt] = useState(false);
  const [copied, setCopied] = useState(false);
  const [cutoff, setCutoff] = useState(DEFAULT_ORDER_CUTOFF);
  const [deposit, setDeposit] = useState<DepositSettings>(EMPTY_DEPOSIT);
  const [depositorName, setDepositorName] = useState("");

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
        setDepositorName(session.session.partner.name);

        const [menuData, orderData] = await Promise.all([
          api<{ items: MenuItem[]; cutoff?: string; deposit?: DepositSettings }>("/api/menu"),
          api<{ orders: OrderRecord[]; deposit?: DepositSettings }>("/api/orders"),
        ]);
        if (cancelled) return;
        setMenu(menuData.items);
        if (menuData.cutoff) setCutoff(menuData.cutoff);
        if (menuData.deposit) setDeposit(menuData.deposit);
        else if (orderData.deposit) setDeposit(orderData.deposit);
        setPastOrders(orderData.orders);

        if (editId) {
          const current = await api<{ order: OrderRecord }>(`/api/orders/${editId}`);
          if (cancelled) return;
          setEditingOrderId(current.order.id);
          setDeliveryDate(current.order.deliveryDate);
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
  const selectedItems = menu.filter((item) => (quantities[item.id] ?? 0) > 0);
  const menuById = useMemo(() => new Map(menu.map((item) => [item.id, item])), [menu]);
  const cutoffLabel = formatCutoffLabel(cutoff);
  const minDeliveryDate = editingOrderId && deliveryDate < earliestDeliveryDate ? deliveryDate : earliestDeliveryDate;

  function quantitiesFromOrder(order: OrderRecord) {
    const nextQty: Record<string, number> = {};
    for (const item of order.items) nextQty[item.menuItemId] = item.quantity;
    return nextQty;
  }

  function findOpenOrderForDate(date: string) {
    return (
      pastOrders.find((order) => order.deliveryDate === date && isPartnerEditable(order.status)) ?? null
    );
  }

  function changeDeliveryDate(next: string) {
    if (!next || next === deliveryDate) return;
    if (next < earliestDeliveryDate && !(editingOrderId && next === deliveryDate)) return;
    setDeliveryDate(next);
    const existing = findOpenOrderForDate(next);
    if (existing) {
      setEditingOrderId(existing.id);
      setQuantities(quantitiesFromOrder(existing));
      showToast(`${formatDeliveryDate(next)} 발주를 불러왔습니다.`);
      return;
    }
    setEditingOrderId(null);
  }

  function openCheckout() {
    if (selectedCount === 0) {
      showToast("먼저 케이크나 쿠키 수량을 담아주세요.");
      return;
    }
    setCheckoutOpen(true);
  }

  useEffect(() => {
    document.body.dataset.orderReceipt = receipt ? "1" : "0";
    return () => {
      delete document.body.dataset.orderReceipt;
    };
  }, [receipt]);

  useVisibleRefresh(() => {
    if (!receipt) return;
    api<{ order: OrderRecord }>(`/api/orders/${receipt.id}`)
      .then((data) => setReceipt(data.order))
      .catch(() => undefined);
  });

  useEffect(() => {
    const onOpen = () => openCheckout();
    window.addEventListener(OPEN_CHECKOUT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_CHECKOUT_EVENT, onOpen);
    // selectedCount is read inside openCheckout via closure; rebind when cart changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCount]);

  async function reloadMenu() {
    const menuData = await api<{ items: MenuItem[]; cutoff?: string }>("/api/menu");
    setMenu(menuData.items);
    if (menuData.cutoff) setCutoff(menuData.cutoff);
    setQuantities((current) => {
      const next = { ...current };
      for (const item of menuData.items) {
        if (item.isSoldOut) delete next[item.id];
      }
      return next;
    });
    return menuData.items;
  }

  function changeQty(id: string, delta: number) {
    const menuItem = menu.find((item) => item.id === id);
    if (menuItem?.isSoldOut) return;
    setQuantities((current) => {
      const next = Math.max(0, Math.min(200, (current[id] ?? 0) + delta));
      return { ...current, [id]: next };
    });
  }

  function reorderLast() {
    if (!lastOrder) return;
    const nextQty: Record<string, number> = {};
    const skipped: string[] = [];
    for (const item of lastOrder.items) {
      const menuItem = menu.find((entry) => entry.id === item.menuItemId);
      if (!menuItem) continue;
      if (menuItem.isSoldOut) {
        skipped.push(menuItem.name);
        continue;
      }
      nextQty[item.menuItemId] = item.quantity;
    }
    if (Object.keys(nextQty).length === 0) {
      showToast("이전 주문의 메뉴가 모두 품절이라 담지 않았습니다.");
      return;
    }
    setQuantities(nextQty);
    if (skipped.length > 0) {
      showToast(`품절된 메뉴(${skipped.join(", ")})는 제외하고 담았습니다.`);
      return;
    }
    showToast("지난 주문 그대로 담았습니다.");
  }

  async function submitOrder() {
    setBusy(true);
    setError("");
    try {
      const items = Object.entries(quantities)
        .filter(([, quantity]) => quantity > 0)
        .map(([menuItemId, quantity]) => ({ menuItemId, quantity }));
      const payload = { deliveryDate, items, depositorName: depositorName.trim() || partner?.name };
      const data = editingOrderId
        ? await api<{ order: OrderRecord }>(`/api/orders/${editingOrderId}`, {
            method: "PATCH",
            body: JSON.stringify(payload),
          })
        : await api<{ order: OrderRecord }>("/api/orders", {
            method: "POST",
            body: JSON.stringify(payload),
          });
      setCheckoutOpen(false);
      setReceipt(data.order);
      setPastOrders((current) => {
        const without = current.filter((order) => order.id !== data.order.id);
        return [data.order, ...without];
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "발주에 실패했습니다.";
      setError(message);
      if (message.includes("품절")) {
        try {
          await reloadMenu();
          showToast(message);
        } catch {
          // Keep the original order error if the menu refresh fails.
        }
      }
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
        <p className="text-sm font-semibold text-[var(--color-amber-dark)]">
          {receipt.status === "취소" ? "발주가 취소되었습니다" : "발주가 접수되었습니다"}
        </p>
        {error ? <p className="mt-2 text-sm text-[var(--color-strawberry)]">{error}</p> : null}
        <div className="mt-1 flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">발주 확인서</h1>
          <DepositStatusBadge order={receipt} />
        </div>
        <section className="card-surface mt-4 p-5">
          <p className="text-sm text-[var(--color-cocoa)]">{receipt.partnerName}</p>
          <p className="text-lg font-semibold">{formatDeliveryDate(receipt.deliveryDate)} 납품</p>
          <p className="mt-4 text-xs text-[var(--color-muted)]">케이크는 부가세 별도, 쿠키는 부가세 0원입니다.</p>
          <ul className="mt-2 space-y-2">
            {receipt.items.map((item) => (
              <li key={item.menuItemId} className="flex items-center justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <CakeThumb name={item.name} imageUrl={menuById.get(item.menuItemId)?.imageUrl} size="sm" />
                  <span>
                    {item.name} {item.quantity}
                    {item.unit}
                  </span>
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
        <DepositPanel order={receipt} deposit={deposit} onOrder={setReceipt} />
        <button
          type="button"
          onClick={copyKakao}
          className="pressable mt-4 min-h-12 w-full rounded-2xl bg-[var(--color-espresso)] text-base font-semibold text-white"
        >
          {copied ? "복사했습니다" : "카톡 발주 문구 복사"}
        </button>
        {receipt.status === "취소" ? (
          <p className="mt-4 text-sm font-semibold text-[var(--color-strawberry)]">이 발주는 취소되었습니다.</p>
        ) : isPartnerCancelable(receipt.status) ? (
          <button
            type="button"
            onClick={() => setConfirmReceiptCancel(true)}
            className="mt-4 min-h-12 w-full rounded-2xl border border-[var(--color-strawberry)] text-sm font-semibold text-[var(--color-strawberry)]"
          >
            발주 취소
          </button>
        ) : null}
        {confirmReceiptCancel && isPartnerCancelable(receipt.status) ? (
          <div className="mt-3 rounded-2xl bg-[var(--color-highlight)] p-3">
            <p className="text-sm font-semibold">이 발주를 취소할까요?</p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={cancelingReceipt}
                onClick={() => setConfirmReceiptCancel(false)}
                className="min-h-11 flex-1 rounded-2xl bg-white text-sm font-semibold disabled:opacity-60"
              >
                닫기
              </button>
              <button
                type="button"
                disabled={cancelingReceipt}
                onClick={async () => {
                  setCancelingReceipt(true);
                  try {
                    const result = await api<{ order: OrderRecord }>(`/api/orders/${receipt.id}`, {
                      method: "DELETE",
                      cache: "no-store",
                    });
                    setReceipt(result.order);
                    setConfirmReceiptCancel(false);
                    showToast("발주를 취소했습니다.");
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "취소하지 못했습니다.");
                  } finally {
                    setCancelingReceipt(false);
                  }
                }}
                className="min-h-11 flex-1 rounded-2xl bg-[var(--color-strawberry)] text-sm font-semibold text-white disabled:opacity-60"
              >
                {cancelingReceipt ? "취소 중..." : "취소 확정"}
              </button>
            </div>
          </div>
        ) : null}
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
              setEditingOrderId(null);
              setDeliveryDate(tomorrowSeoul());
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
      <header className="sticky top-0 z-20 border-b border-[var(--color-line)] bg-[color-mix(in_srgb,var(--color-cream)_96%,transparent)] px-4 py-3 safe-top">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[var(--color-amber-dark)]">소진담 서산점</p>
            <h1 className="text-lg font-bold">{partner?.name ?? "발주"}</h1>
          </div>
          <button type="button" onClick={logout} className="min-h-11 rounded-full px-3 text-sm text-[var(--color-cocoa)]">
            나가기
          </button>
        </div>
        <div className="mt-2 flex items-center gap-1.5">
          <span className="sr-only" id="delivery-label">
            납품일
          </span>
          {[
            { label: "내일", value: earliestDeliveryDate },
            { label: "모레", value: addDays(today, 2) },
          ].map((chip) => (
            <button
              key={chip.value}
              type="button"
              onClick={() => changeDeliveryDate(chip.value)}
              className={`min-h-10 shrink-0 rounded-full px-2.5 text-[13px] font-semibold ${
                deliveryDate === chip.value
                  ? "bg-[var(--color-espresso)] text-white"
                  : "bg-[var(--color-surface-2)] text-[var(--color-cocoa)]"
              }`}
            >
              {chip.label}
            </button>
          ))}
          <input
            id="delivery"
            type="date"
            aria-labelledby="delivery-label"
            min={minDeliveryDate}
            value={deliveryDate}
            onChange={(event) => changeDeliveryDate(event.target.value)}
            lang="ko"
            className="min-h-10 min-w-0 flex-1 rounded-2xl border border-[var(--color-line-strong)] bg-white px-2 text-sm"
          />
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
                category === item.id ? "bg-[var(--color-espresso)] text-white" : "bg-[var(--color-surface-2)] text-[var(--color-cocoa)]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <main className="px-4 py-4">
        {lastOrder && !editingOrderId ? (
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
              const soldOut = item.isSoldOut;
              return (
                <li key={item.id} className={`card-surface p-3.5 ${soldOut ? "opacity-60" : ""}`}>
                  <div className="flex items-center gap-3">
                    <CakeThumb name={item.name} imageUrl={item.imageUrl} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs text-[var(--color-muted)]">{item.category}</p>
                        {soldOut ? (
                          <span className="rounded-full bg-[#f3e4e4] px-2 py-0.5 text-xs font-bold text-[var(--color-strawberry)]">품절</span>
                        ) : null}
                      </div>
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
                        disabled={soldOut}
                        onClick={() => changeQty(item.id, -1)}
                        className="pressable flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--color-line)] bg-white text-2xl disabled:opacity-40"
                      >
                        −
                      </button>
                      <span className="w-7 text-center text-lg font-bold tabular">{soldOut ? 0 : qty}</span>
                      <button
                        type="button"
                        aria-label={`${item.name} 수량 늘리기`}
                        disabled={soldOut}
                        onClick={() => changeQty(item.id, 1)}
                        className="pressable flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-amber)] text-2xl text-white disabled:opacity-40"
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
          onClick={openCheckout}
          className="pressable float-shadow mx-auto flex min-h-14 w-full max-w-lg items-center justify-between rounded-[20px] bg-[var(--color-espresso)] px-4 text-white"
        >
          <span className="text-sm font-semibold">
            {formatDeliveryDate(deliveryDate)} · 총 {totals.cakePans}판 / 쿠키 {totals.cookieCount}개
          </span>
          <span className="flex items-center gap-2">
            <span className="text-base font-bold tabular">{formatKRW(totals.grandTotal)}</span>
            <span className="text-sm font-semibold">발주서 ›</span>
          </span>
        </button>
      </div>

      {checkoutOpen ? (
        <div className="fixed inset-0 z-50 bg-[rgba(31,27,24,0.36)]" onClick={() => setCheckoutOpen(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkout-title"
            className="sheet-enter float-shadow absolute inset-x-0 bottom-0 mx-auto max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] border border-[var(--color-line)] bg-[var(--color-paper)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-[var(--color-line)]" />
            <h2 id="checkout-title" className="text-xl font-bold">
              {editingOrderId ? "발주 수정" : "발주 확인"}
            </h2>
            <p className="mt-4 text-sm font-semibold">납품일</p>
            <p className="mt-1 text-lg font-semibold">{formatDeliveryDate(deliveryDate)} 납품</p>
            {isPastCutoff(deliveryDate, new Date(), cutoff) ? (
              <p className="mt-2 rounded-2xl bg-[var(--color-highlight)] px-3 py-2 text-sm text-[var(--color-amber-dark)]">
                전일 {cutoffLabel} 마감이 지났습니다. 테스트·긴급 발주는 계속 넣을 수 있습니다.
              </p>
            ) : (
              <p className="mt-2 text-sm text-[var(--color-muted)]">기본 마감은 {cutoffLabel}까지입니다.</p>
            )}

            <ul className="mt-4 space-y-2">
              {selectedItems.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 rounded-2xl bg-white px-3 py-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <CakeThumb name={item.name} imageUrl={item.imageUrl} size="sm" />
                    <span className="truncate">
                      {item.name} {quantities[item.id]}
                      {item.unit}
                    </span>
                  </span>
                  <span className="tabular">{formatKRW(item.unitPrice * (quantities[item.id] ?? 0))}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 space-y-1 rounded-2xl bg-white px-4 py-3 text-sm">
              <p>
                케이크 {totals.cakePans}판 · 쿠키 {totals.cookieCount}개
              </p>
              <p>공급가액 {formatKRW(totals.supplyAmount)}</p>
              <p>부가세 {formatKRW(totals.vatAmount)}</p>
              <p className="text-lg font-bold tabular">합계 {formatKRW(totals.grandTotal)}</p>
            </div>
            <p className="mt-3 rounded-2xl bg-[var(--color-highlight)] px-3 py-2 text-sm text-[var(--color-cocoa)]">
              입금 확인 후 발주가 확정됩니다.
            </p>
            <label className="mt-4 block text-sm font-semibold" htmlFor="depositor-name">
              입금자명
            </label>
            <input
              id="depositor-name"
              value={depositorName}
              maxLength={40}
              onChange={(event) => setDepositorName(event.target.value.slice(0, 40))}
              placeholder={partner?.name ?? "카페명"}
              className="mt-2 min-h-12 w-full rounded-2xl border border-[var(--color-line-strong)] bg-white px-4 text-base"
            />
            {error ? <p className="mt-3 text-sm text-[var(--color-strawberry)]">{error}</p> : null}
            <button
              type="button"
              disabled={busy || selectedCount === 0}
              onClick={submitOrder}
              className="pressable mt-4 min-h-12 w-full rounded-2xl bg-[var(--color-amber)] text-base font-semibold text-white disabled:opacity-50"
            >
              {busy ? "저장 중..." : editingOrderId ? "발주 수정하기" : "발주 넣기"}
            </button>
          </section>
        </div>
      ) : null}

      <PartnerNav />
    </div>
  );
}
