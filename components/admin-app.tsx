"use client";

import { useRouter } from "next/navigation";
import { Fragment, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AdminAlerts } from "@/components/admin-alerts";
import { AdminNotificationSettings } from "@/components/admin-notification-settings";
import { CakeThumb } from "@/components/cake-thumb";
import { DepositStatusBadge } from "@/components/deposit-panel";
import { useToast } from "@/components/toast";
import { api } from "@/lib/client";
import { copyText } from "@/lib/clipboard";
import { formatKakaoOrder, formatOwnerOrdersCopy } from "@/lib/kakao";
import { formatProductionSheetCopy } from "@/lib/production-copy";
import { compressMenuPhoto, parseKrwInput } from "@/lib/compress-image";
import { isAwaitingDeposit } from "@/lib/deposit";
import { currentMonthSeoul, formatDeliveryDate, formatKRW, formatKstDateTime, seoulNowParts, todaySeoul, tomorrowSeoul } from "@/lib/format";
import { useVisibleRefresh } from "@/lib/visible-refresh";
import { MENU_CATEGORIES } from "@/lib/seed";
import type { DailySummary, DepositSettings, MenuItem, MonthlySettlement, NotificationRecord, OrderRecord, OrderStatus, PartnerRecord, SettlementItemRow } from "@/lib/types";

type Tab = "live" | "today" | "settle" | "manage";
type ManageTab = "menu" | "partners" | "alerts";

const STATUSES: OrderStatus[] = ["입금 대기", "접수됨", "확인완료", "납품완료", "취소"];

const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  접수됨: "확인완료",
  확인완료: "납품완료",
};

const EMPTY_DEPOSIT: DepositSettings = { bankName: "", accountNumber: "", accountHolder: "", guideNote: "" };

export function AdminApp() {
  const router = useRouter();
  const showToast = useToast();
  const [tab, setTab] = useState<Tab>("live");
  const [manageTab, setManageTab] = useState<ManageTab>("partners");
  const [date, setDate] = useState(todaySeoul());
  const [month, setMonth] = useState(currentMonthSeoul());
  const [todaySummary, setTodaySummary] = useState<DailySummary | null>(null);
  const [summary, setSummary] = useState<DailySummary | null>(null);
  const [settlement, setSettlement] = useState<MonthlySettlement | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [partners, setPartners] = useState<PartnerRecord[]>([]);
  const [soldOutOnly, setSoldOutOnly] = useState(false);
  const [awaitingOnly, setAwaitingOnly] = useState(false);
  const [depositSettings, setDepositSettings] = useState<DepositSettings>(EMPTY_DEPOSIT);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [kpiFlash, setKpiFlash] = useState(false);
  const today = seoulNowParts().date;
  const dateRef = useRef(date);
  const monthRef = useRef(month);
  const tabRef = useRef(tab);

  useEffect(() => {
    dateRef.current = date;
    monthRef.current = month;
    tabRef.current = tab;
  }, [date, month, tab]);

  async function ensureAdmin() {
    const session = await api<{ session: { role: string } | null }>("/api/auth/session");
    if (session.session?.role !== "admin") {
      router.replace("/admin/login");
      return false;
    }
    return true;
  }

  async function loadDaily(nextDate = date) {
    const data = await api<{ summary: DailySummary }>(`/api/admin/daily?date=${nextDate}`);
    setSummary(data.summary);
  }

  async function loadToday() {
    const data = await api<{ summary: DailySummary }>(`/api/admin/daily?date=${today}`);
    setTodaySummary(data.summary);
  }

  async function loadSettle(nextMonth = month) {
    const data = await api<{ settlement: MonthlySettlement }>(`/api/admin/settlement?month=${nextMonth}`);
    setSettlement(data.settlement);
  }

  async function loadMenu() {
    const data = await api<{ items: MenuItem[] }>("/api/admin/menu");
    setMenu(data.items);
  }

  async function loadPartners() {
    const data = await api<{ partners: PartnerRecord[] }>("/api/admin/partners", { cache: "no-store" });
    setPartners(data.partners);
  }

  async function loadDepositSettings() {
    const data = await api<{ settings: DepositSettings }>("/api/admin/deposit-settings", { cache: "no-store" });
    setDepositSettings(data.settings);
  }

  useEffect(() => {
    ensureAdmin()
      .then((ok) => {
        if (!ok) return;
        return Promise.all([loadDaily(), loadToday(), loadSettle(), loadMenu(), loadPartners(), loadDepositSettings()]);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "불러오지 못했습니다."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const origin = useMemo(() => (typeof window === "undefined" ? "" : window.location.origin), []);
  const awaitingDepositCount = (summary?.orders ?? []).filter((order) => isAwaitingDeposit(order.status)).length;
  const todayAwaitingDeposit = (todaySummary?.orders ?? []).filter((order) => isAwaitingDeposit(order.status)).length;
  const visibleLiveOrders = (summary?.orders ?? []).filter((order) => !awaitingOnly || isAwaitingDeposit(order.status));

  function applyOrder(order: OrderRecord) {
    const patch = (summary: DailySummary | null) => {
      if (!summary) return summary;
      const exists = summary.orders.some((item) => item.id === order.id);
      if (!exists && order.deliveryDate !== summary.date) return summary;
      const orders = exists
        ? summary.orders.map((item) => (item.id === order.id ? order : item))
        : [...summary.orders, order];
      return { ...summary, orders };
    };
    setSummary((current) => patch(current));
    setTodaySummary((current) => patch(current));
  }

  async function refreshOwnerData() {
    const currentDate = dateRef.current;
    const currentMonth = monthRef.current;
    const jobs: Array<Promise<unknown>> = [loadDaily(currentDate), loadToday()];
    if (tabRef.current === "settle") jobs.push(loadSettle(currentMonth));
    await Promise.all(jobs);
  }

  useVisibleRefresh(() => {
    refreshOwnerData().catch(() => undefined);
  });

  async function changeStatus(orderId: string, status: OrderStatus) {
    setError("");
    try {
      const result = await api<{ order: OrderRecord }>(`/api/admin/orders/${orderId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      if (result.order) applyOrder(result.order);
      await refreshOwnerData();
      showToast(status === "취소" ? "발주를 취소했습니다." : `${status} 상태로 바꿨습니다.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "상태를 바꾸지 못했습니다.");
    }
  }

  async function confirmDeposit(orderId: string) {
    setError("");
    try {
      const result = await api<{ order: OrderRecord }>(`/api/admin/orders/${orderId}/confirm-deposit`, { method: "POST" });
      if (result.order) applyOrder(result.order);
      await refreshOwnerData();
      showToast("입금을 확인하고 발주를 확정했습니다.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "입금을 확인하지 못했습니다.");
    }
  }

  async function deleteCanceledOrder(orderId: string) {
    setError("");
    try {
      await api(`/api/admin/orders/${orderId}`, { method: "DELETE", cache: "no-store" });
      setSummary((current) =>
        current ? { ...current, orders: current.orders.filter((order) => order.id !== orderId) } : current,
      );
      setTodaySummary((current) =>
        current ? { ...current, orders: current.orders.filter((order) => order.id !== orderId) } : current,
      );
      await refreshOwnerData();
      showToast("취소된 발주를 삭제했습니다.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "삭제하지 못했습니다.");
    }
  }

  async function downloadCsv() {
    const response = await fetch(`/api/admin/settlement/csv?month=${month}`, { credentials: "include" });
    if (response.status === 401) {
      router.replace("/admin/login");
      return;
    }
    if (!response.ok) {
      setError("CSV를 내려받지 못했습니다.");
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `sojindam-${month}-settlement.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast("정산 CSV를 내려받았습니다.");
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/admin/login");
  }

  function handleLiveEvent(notification: NotificationRecord) {
    setKpiFlash(true);
    window.setTimeout(() => setKpiFlash(false), 900);
    refreshOwnerData().catch(() => undefined);
    if (notification.deliveryDate.startsWith(monthRef.current) && tabRef.current !== "settle") {
      loadSettle(monthRef.current).catch(() => undefined);
    }
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-5xl px-4 py-5 pb-28">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[var(--color-amber-dark)]">소진담 서산점</p>
            <h1 className="text-2xl font-bold">사장님 관리</h1>
          </div>
          <button type="button" onClick={logout} className="min-h-11 rounded-full bg-white px-4 text-sm font-medium">
            나가기
          </button>
        </div>
        <AdminAlerts onLiveEvent={handleLiveEvent} />
      </header>

      <section className={`mt-4 grid grid-cols-2 gap-2 md:grid-cols-4 ${kpiFlash ? "kpi-flash rounded-[18px]" : ""}`}>
        <Kpi label="오늘 총 판수" value={`${todaySummary?.cakePans ?? 0}판`} />
        <Kpi label="오늘 쿠키" value={`${todaySummary?.cookieCount ?? 0}개`} />
        <Kpi label="입금 대기" value={`${todayAwaitingDeposit}건`} />
        <Kpi label="오늘 예상 합계" value={formatKRW(todaySummary?.grandTotal ?? 0)} />
      </section>

      {error ? <p className="mt-3 text-sm text-[var(--color-strawberry)]">{error}</p> : null}
      {notice ? <p className="mt-3 text-sm text-[var(--color-sage)]">{notice}</p> : null}

      {tab === "live" ? (
        <section className="mt-5 space-y-4">
          <DatePicker
            date={date}
            onChange={async (next) => {
              setDate(next);
              await loadDaily(next);
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">실시간 주문</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  const text = formatOwnerOrdersCopy(visibleLiveOrders, date);
                  const copied = text ? await copyText(text) : false;
                  showToast(copied ? "복사했어요" : "복사하지 못했습니다.");
                }}
                className="min-h-11 rounded-full bg-white px-4 text-sm font-semibold"
              >
                전체 복사
              </button>
              <button
                type="button"
                aria-pressed={awaitingOnly}
                onClick={() => setAwaitingOnly((value) => !value)}
                className={`min-h-11 rounded-full px-4 text-sm font-semibold ${
                  awaitingOnly ? "bg-[var(--color-espresso)] text-white" : "bg-white"
                }`}
              >
                입금 대기 {awaitingDepositCount}건
              </button>
            </div>
          </div>
          {!summary ? (
            <div className="skeleton h-32 rounded-[18px]" />
          ) : visibleLiveOrders.length === 0 ? (
            <EmptyState
              title={awaitingOnly ? "입금 대기 발주가 없습니다" : "이 날짜에 들어온 발주가 없습니다"}
              body="거래처가 발주를 넣으면 새로고침 없이 바로 표시됩니다."
            />
          ) : (
            <div className="space-y-3">
              {visibleLiveOrders.map((order) => (
                <OrderCard
                  key={order.id}
                  order={order}
                  onChangeStatus={changeStatus}
                  onConfirmDeposit={confirmDeposit}
                  onDelete={deleteCanceledOrder}
                />
              ))}
            </div>
          )}
        </section>
      ) : null}

      {tab === "today" ? (
        <section className="mt-5 space-y-4">
          <DatePicker
            date={date}
            onChange={async (next) => {
              setDate(next);
              await loadDaily(next);
            }}
          />
          {summary ? (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                <Kpi label="총 발주 건수" value={`${summary.orderCount}건`} />
                <Kpi label="총 케이크" value={`${summary.cakePans}판`} />
                <Kpi label="총 쿠키" value={`${summary.cookieCount}개`} />
                <Kpi label="공급가액" value={formatKRW(summary.supplyAmount)} />
                <Kpi label="부가세" value={formatKRW(summary.vatAmount)} />
                <Kpi label="최종 합계" value={formatKRW(summary.grandTotal)} />
              </div>
              <div className="card-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold">제과실 생산 집계표</h2>
                  <button
                    type="button"
                    onClick={async () => {
                      const copied = await copyText(formatProductionSheetCopy(summary));
                      showToast(copied ? "복사했어요" : "복사하지 못했습니다.");
                    }}
                    className="min-h-11 rounded-full bg-white px-4 text-sm font-semibold"
                  >
                    복사
                  </button>
                </div>
                <p className="mt-1 text-sm text-[var(--color-cocoa)]">케이크는 판, 쿠키는 개로 따로 집계합니다.</p>
                {summary.production.length === 0 ? (
                  <p className="mt-3 text-sm text-[var(--color-cocoa)]">이 날짜에 생산할 품목이 없습니다.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-[var(--color-line)]">
                    {summary.production.map((row) => (
                      <li key={row.menuItemId} className="flex items-center justify-between py-3 text-sm">
                        <span>
                          {row.name}
                          {row.category !== row.name ? (
                            <span className="ml-2 text-[var(--color-muted)]">{row.category}</span>
                          ) : null}
                        </span>
                        <strong className="tabular">
                          {row.quantity}
                          {row.unit}
                        </strong>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <div className="skeleton h-40 rounded-[18px]" />
          )}
        </section>
      ) : null}

      {tab === "settle" ? (
        <section className="mt-5 space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm font-semibold">
              정산 월
              <input
                type="month"
                value={month}
                onChange={async (event) => {
                  setMonth(event.target.value);
                  await loadSettle(event.target.value);
                }}
                lang="ko"
                className="mt-2 block min-h-12 rounded-2xl border border-[var(--color-line-strong)] bg-white px-4"
              />
            </label>
            <button
              type="button"
              onClick={downloadCsv}
              className="pressable min-h-12 rounded-2xl bg-[var(--color-amber)] px-4 text-sm font-semibold text-white"
            >
              CSV 다운로드
            </button>
          </div>
          {settlement ? (
            <>
              {settlement.totals.orderCount === 0 ? (
                <p className="card-surface p-4 text-sm text-[var(--color-cocoa)]">이 달에 정산할 발주가 없습니다.</p>
              ) : null}
              <div className="space-y-3 md:hidden">
                {settlement.rows.map((row) => (
                  <article key={row.partnerId} className="card-surface bg-white p-4">
                    <h3 className="font-semibold">{row.partnerName}</h3>
                    <p className="mt-1 text-sm text-[var(--color-cocoa)]">
                      {row.orderCount}건 · 케이크 {row.cakePans}판 · 쿠키 {row.cookieCount}개
                    </p>
                    <dl className="mt-3 space-y-1 text-sm">
                      <div className="flex justify-between"><dt>공급가액</dt><dd className="tabular">{formatKRW(row.supplyAmount)}</dd></div>
                      <div className="flex justify-between"><dt>부가세</dt><dd className="tabular">{formatKRW(row.vatAmount)}</dd></div>
                      <div className="flex justify-between font-bold"><dt>합계</dt><dd className="tabular">{formatKRW(row.grandTotal)}</dd></div>
                    </dl>
                    <SettlementItemList items={row.items} />
                  </article>
                ))}
                <article className="card-surface p-4">
                  <h3 className="font-semibold">합계</h3>
                  <p className="mt-1 text-sm text-[var(--color-cocoa)]">
                    {settlement.totals.orderCount}건 · 케이크 {settlement.totals.cakePans}판 · 쿠키 {settlement.totals.cookieCount}개
                  </p>
                  <dl className="mt-3 space-y-1 text-sm">
                    <div className="flex justify-between"><dt>공급가액</dt><dd className="tabular">{formatKRW(settlement.totals.supplyAmount)}</dd></div>
                    <div className="flex justify-between"><dt>부가세</dt><dd className="tabular">{formatKRW(settlement.totals.vatAmount)}</dd></div>
                    <div className="flex justify-between font-bold"><dt>합계</dt><dd className="tabular">{formatKRW(settlement.totals.grandTotal)}</dd></div>
                  </dl>
                </article>
              </div>
              <div className="hidden overflow-x-auto rounded-[18px] border border-[var(--color-line)] bg-white md:block">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-[var(--color-paper)]">
                    <tr>
                      {["거래처", "건수", "케이크", "쿠키", "공급가액", "부가세", "합계"].map((head) => (
                        <th key={head} className="px-3 py-3 font-semibold">
                          {head}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {settlement.rows.map((row) => (
                      <Fragment key={row.partnerId}>
                        <tr className="border-t border-[var(--color-line)]">
                          <td className="px-3 py-3">{row.partnerName}</td>
                          <td className="px-3 py-3 tabular">{row.orderCount}</td>
                          <td className="px-3 py-3 tabular">{row.cakePans}판</td>
                          <td className="px-3 py-3 tabular">{row.cookieCount}개</td>
                          <td className="px-3 py-3 tabular">{formatKRW(row.supplyAmount)}</td>
                          <td className="px-3 py-3 tabular">{formatKRW(row.vatAmount)}</td>
                          <td className="px-3 py-3 tabular">{formatKRW(row.grandTotal)}</td>
                        </tr>
                        <tr className="border-t border-[var(--color-line)] bg-[var(--color-cream)]">
                          <td colSpan={7} className="px-3 py-3">
                            <SettlementItemList items={row.items} />
                          </td>
                        </tr>
                      </Fragment>
                    ))}
                    <tr className="border-t border-[var(--color-line)] font-bold">
                      <td className="px-3 py-3">합계</td>
                      <td className="px-3 py-3 tabular">{settlement.totals.orderCount}</td>
                      <td className="px-3 py-3 tabular">{settlement.totals.cakePans}판</td>
                      <td className="px-3 py-3 tabular">{settlement.totals.cookieCount}개</td>
                      <td className="px-3 py-3 tabular">{formatKRW(settlement.totals.supplyAmount)}</td>
                      <td className="px-3 py-3 tabular">{formatKRW(settlement.totals.vatAmount)}</td>
                      <td className="px-3 py-3 tabular">{formatKRW(settlement.totals.grandTotal)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <article className="card-surface p-4">
                <h3 className="font-semibold">월별 품목별 합계</h3>
                {settlement.itemTotals.length === 0 ? (
                  <p className="mt-3 text-sm text-[var(--color-cocoa)]">이 달에 집계할 품목이 없습니다.</p>
                ) : (
                  <SettlementItemList items={settlement.itemTotals} />
                )}
              </article>
            </>
          ) : (
            <div className="skeleton h-40 rounded-[18px]" />
          )}
        </section>
      ) : null}

      {tab === "manage" ? (
        <section className="mt-5 space-y-4">
          <div className="flex gap-2 overflow-x-auto">
            {[
              ["partners", "거래처·PIN"],
              ["menu", "메뉴 관리"],
              ["alerts", "알림 설정"],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setManageTab(id as ManageTab)}
                className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold ${
                  manageTab === id ? "bg-[var(--color-espresso)] text-white" : "bg-[var(--color-surface-2)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {manageTab === "menu" ? (
            <MenuManager
              menu={menu}
              soldOutOnly={soldOutOnly}
              onSoldOutOnly={setSoldOutOnly}
              onReload={loadMenu}
              onError={setError}
              onNotice={setNotice}
            />
          ) : null}
          {manageTab === "partners" ? (
            <>
              <DepositSettingsCard
                key={`${depositSettings.bankName}|${depositSettings.accountNumber}|${depositSettings.accountHolder}|${depositSettings.guideNote}`}
                settings={depositSettings}
                onSaved={setDepositSettings}
                onError={setError}
                onNotice={setNotice}
              />
              <PartnerManager
                partners={partners}
                origin={origin}
                onPartners={setPartners}
                onReload={loadPartners}
                onError={setError}
                onNotice={setNotice}
              />
            </>
          ) : null}
          {manageTab === "alerts" ? <AdminNotificationSettings onError={setError} onNotice={setNotice} /> : null}
        </section>
      ) : null}

      <nav aria-label="사장님 메뉴" className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--color-line)] bg-[color-mix(in_srgb,var(--color-cream)_96%,transparent)]">
        <ul className="mx-auto grid max-w-5xl grid-cols-4 px-2 pt-1 safe-bottom">
          {[
            ["live", "실시간 주문"],
            ["today", "오늘 생산표"],
            ["settle", "월별 정산"],
            ["manage", "관리·설정"],
          ].map(([id, label]) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => setTab(id as Tab)}
                className={`flex min-h-12 w-full items-center justify-center rounded-2xl px-1 text-[13px] font-semibold ${
                  tab === id ? "bg-[var(--color-espresso)] text-white" : "text-[var(--color-cocoa)]"
                }`}
              >
                {label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

function DatePicker({ date, onChange }: { date: string; onChange: (value: string) => Promise<void> | void }) {
  const today = todaySeoul();
  const tomorrow = tomorrowSeoul();
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        {[
          { label: "오늘", value: today },
          { label: "내일", value: tomorrow },
        ].map((chip) => (
          <button
            key={chip.value}
            type="button"
            onClick={() => onChange(chip.value)}
            className={`min-h-11 rounded-full px-4 text-sm font-semibold ${
              date === chip.value ? "bg-[var(--color-espresso)] text-white" : "bg-white text-[var(--color-cocoa)]"
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-semibold">
          납품일
          <input
            type="date"
            value={date}
            onChange={(event) => onChange(event.target.value)}
            lang="ko"
            className="mt-2 block min-h-12 rounded-2xl border border-[var(--color-line-strong)] bg-white px-4"
          />
        </label>
        <p className="pb-3 text-sm text-[var(--color-cocoa)]">{formatDeliveryDate(date)}</p>
      </div>
    </div>
  );
}

function OrderCard({
  order,
  onChangeStatus,
  onConfirmDeposit,
  onDelete,
}: {
  order: OrderRecord;
  onChangeStatus: (orderId: string, status: OrderStatus) => Promise<void>;
  onConfirmDeposit: (orderId: string) => Promise<void>;
  onDelete: (orderId: string) => Promise<void>;
}) {
  const showToast = useToast();
  const next = NEXT_STATUS[order.status];
  const [confirming, setConfirming] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmingDeposit, setConfirmingDeposit] = useState(false);
  const confirmRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (confirming) confirmRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [confirming]);
  const canceled = order.status === "취소";
  const awaiting = isAwaitingDeposit(order.status);
  const reported = awaiting && Boolean(order.depositReportedAt);
  return (
    <article
      className={`card-surface p-4 ${
        canceled ? "bg-[var(--color-paper)] opacity-70" : reported ? "bg-[#fff4e8]" : "bg-white"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className={`font-semibold ${canceled ? "text-[var(--color-muted)] line-through" : ""}`}>{order.partnerName}</h3>
          <p className="text-sm font-semibold text-[var(--color-cocoa)]">납품일 {formatDeliveryDate(order.deliveryDate)}</p>
          <p className="text-sm text-[var(--color-cocoa)]">
            케이크 {order.cakePans}판 · 쿠키 {order.cookieCount}개 · {formatKRW(order.grandTotal)}
          </p>
        </div>
        <DepositStatusBadge order={order} />
      </div>
      {reported ? (
        <p className="mt-2 rounded-2xl bg-white px-3 py-2 text-sm text-[var(--color-amber-dark)]">
          입금 확인 요청 · {order.depositDepositorName || order.partnerName}
          {order.depositReportedAt ? ` · ${formatKstDateTime(order.depositReportedAt)}` : ""}
        </p>
      ) : null}
      <ul className="mt-2 text-sm text-[var(--color-cocoa)]">
        {order.items.map((item) => (
          <li key={item.menuItemId}>
            {item.name} {item.quantity}
            {item.unit}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={async () => {
            const copied = await copyText(formatKakaoOrder(order, { includeDepositStatus: true }));
            showToast(copied ? "복사했어요" : "복사하지 못했습니다.");
          }}
          className="min-h-11 rounded-2xl bg-[var(--color-espresso)] px-4 text-sm font-semibold text-white"
        >
          복사
        </button>
        {awaiting ? (
          <button
            type="button"
            disabled={confirmingDeposit}
            onClick={async () => {
              setConfirmingDeposit(true);
              try {
                await onConfirmDeposit(order.id);
              } finally {
                setConfirmingDeposit(false);
              }
            }}
            className="pressable min-h-11 rounded-2xl bg-[var(--color-amber)] px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            {confirmingDeposit ? "확인 중..." : "입금 확인 · 발주 확정"}
          </button>
        ) : null}
        {next ? (
          <button
            type="button"
            onClick={() => onChangeStatus(order.id, next)}
            className="pressable min-h-11 rounded-2xl bg-[var(--color-amber)] px-4 text-sm font-semibold text-white"
          >
            {next}로 변경
          </button>
        ) : null}
        <select
          value={order.status}
          onChange={(event) => {
            const status = event.target.value as OrderStatus;
            if (status === "취소") {
              setConfirming(true);
              return;
            }
            if (status === "입금 대기") return;
            void onChangeStatus(order.id, status);
          }}
          className="min-h-11 rounded-2xl border border-[var(--color-line-strong)] bg-[var(--color-paper)] px-3 text-sm"
          aria-label={`${order.partnerName} 발주 상태`}
        >
          {(awaiting ? (["입금 대기", "취소"] as OrderStatus[]) : STATUSES).map((status) => (
            <option key={status}>{status}</option>
          ))}
        </select>
        {!canceled ? (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="min-h-11 rounded-2xl border border-[var(--color-strawberry)] px-4 text-sm font-semibold text-[var(--color-strawberry)]"
          >
            발주 취소
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmingDelete(true)}
            className="min-h-11 rounded-2xl border border-[var(--color-strawberry)] px-4 text-sm font-semibold text-[var(--color-strawberry)]"
          >
            삭제
          </button>
        )}
      </div>
      {confirming && !canceled ? (
        <div ref={confirmRef} className="mt-3 rounded-2xl bg-[var(--color-highlight)] p-3">
          <p className="text-sm font-semibold">정말 취소할까요?</p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={canceling}
              onClick={() => setConfirming(false)}
              className="min-h-11 flex-1 rounded-2xl bg-white text-sm font-semibold disabled:opacity-60"
            >
              닫기
            </button>
            <button
              type="button"
              disabled={canceling}
              onClick={async () => {
                setCanceling(true);
                try {
                  await onChangeStatus(order.id, "취소");
                  setConfirming(false);
                } finally {
                  setCanceling(false);
                }
              }}
              className="min-h-11 flex-1 rounded-2xl bg-[var(--color-strawberry)] text-sm font-semibold text-white disabled:opacity-60"
            >
              {canceling ? "취소 중..." : "취소 확정"}
            </button>
          </div>
        </div>
      ) : null}
      {confirmingDelete && canceled ? (
        <div className="mt-3 rounded-2xl bg-[var(--color-highlight)] p-3">
          <p className="text-sm font-semibold">취소된 발주를 완전히 삭제할까요?</p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmingDelete(false)}
              className="min-h-11 flex-1 rounded-2xl bg-white text-sm font-semibold disabled:opacity-60"
            >
              닫기
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={async () => {
                setDeleting(true);
                try {
                  await onDelete(order.id);
                  setConfirmingDelete(false);
                } finally {
                  setDeleting(false);
                }
              }}
              className="min-h-11 flex-1 rounded-2xl bg-[var(--color-strawberry)] text-sm font-semibold text-white disabled:opacity-60"
            >
              {deleting ? "삭제 중..." : "삭제 확정"}
            </button>
          </div>
        </div>
      ) : null}
    </article>
  );
}

function SettlementItemList({ items }: { items: SettlementItemRow[] }) {
  if (items.length === 0) {
    return <p className="mt-3 text-sm text-[var(--color-cocoa)]">품목 내역이 없습니다.</p>;
  }
  return (
    <ul className="mt-3 divide-y divide-[var(--color-line)] border-t border-[var(--color-line)]">
      {items.map((item) => (
        <li key={item.menuItemId} className="flex items-start justify-between gap-3 py-2 text-sm">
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
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="card-surface p-3">
      <p className="text-xs text-[var(--color-muted)]">{label}</p>
      <p className="mt-1 text-lg font-bold tabular">{value}</p>
    </div>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-[18px] border border-dashed border-[var(--color-line)] bg-white/70 px-5 py-10 text-center">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-2 text-sm text-[var(--color-cocoa)]">{body}</p>
    </div>
  );
}

function MenuManager({
  menu,
  soldOutOnly,
  onSoldOutOnly,
  onReload,
  onError,
  onNotice,
}: {
  menu: MenuItem[];
  soldOutOnly: boolean;
  onSoldOutOnly: (value: boolean) => void;
  onReload: () => Promise<void>;
  onError: (value: string) => void;
  onNotice: (value: string) => void;
}) {
  const soldOutCount = menu.filter((item) => item.isSoldOut).length;
  const visibleMenu = soldOutOnly ? menu.filter((item) => item.isSoldOut) : menu;

  async function save(item: MenuItem, patch: Partial<MenuItem>) {
    onError("");
    try {
      await api(`/api/admin/menu/${item.id}`, { method: "PATCH", body: JSON.stringify(patch) });
      await onReload();
      onNotice(
        patch.isSoldOut !== undefined
          ? patch.isSoldOut
            ? `${item.name}을(를) 품절 처리했습니다.`
            : `${item.name}을(를) 판매중으로 바꿨습니다.`
          : patch.unitPrice !== undefined
            ? `${item.name} 단가를 저장했습니다.`
            : patch.imageUrl === null
              ? `${item.name} 사진을 삭제했습니다.`
              : patch.imageUrl
                ? `${item.name} 사진을 저장했습니다.`
                : "메뉴를 저장했습니다.",
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "저장하지 못했습니다.");
    }
  }

  async function addItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const unit = String(form.get("unit")) as "판" | "개";
    const parsedPrice = parseKrwInput(String(form.get("unitPrice") ?? ""));
    if (!parsedPrice.ok) {
      onError(parsedPrice.message);
      return;
    }
    try {
      await api("/api/admin/menu", {
        method: "POST",
        body: JSON.stringify({
          name: String(form.get("name")),
          category: String(form.get("category")),
          unitPrice: parsedPrice.value,
          unit,
          vatRate: unit === "개" ? 0 : 0.1,
          available: true,
        }),
      });
      event.currentTarget.reset();
      await onReload();
      onNotice("새 메뉴를 추가했습니다.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "추가하지 못했습니다.");
    }
  }

  return (
    <section className="space-y-4">
      <form onSubmit={addItem} className="grid gap-3 card-surface p-4 md:grid-cols-5">
        <input name="name" required placeholder="품목명" className="min-h-12 rounded-2xl border border-[var(--color-line-strong)] bg-white px-3" />
        <select name="category" required defaultValue="일반" className="min-h-12 rounded-2xl border border-[var(--color-line-strong)] bg-white px-3">
          {MENU_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
        <input name="unitPrice" required inputMode="numeric" pattern="[0-9]*" placeholder="단가" className="min-h-12 rounded-2xl border border-[var(--color-line-strong)] bg-white px-3" />
        <select name="unit" className="min-h-12 rounded-2xl border border-[var(--color-line-strong)] bg-white px-3">
          <option value="판">판</option>
          <option value="개">개</option>
        </select>
        <button type="submit" className="min-h-12 rounded-2xl bg-[var(--color-espresso)] font-semibold text-white">
          메뉴 추가
        </button>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">품절 {soldOutCount}종</p>
        <button
          type="button"
          aria-pressed={soldOutOnly}
          onClick={() => onSoldOutOnly(!soldOutOnly)}
          className={`min-h-11 rounded-full px-4 text-sm font-semibold ${
            soldOutOnly ? "bg-[var(--color-espresso)] text-white" : "bg-white"
          }`}
        >
          품절만 보기
        </button>
      </div>
      {visibleMenu.length === 0 ? (
        <p className="text-sm text-[var(--color-cocoa)]">품절된 메뉴가 없습니다.</p>
      ) : null}
      <ul className="space-y-3">
        {visibleMenu.map((item) => (
          <MenuItemEditor key={`${item.id}-${item.unitPrice}-${item.imageUrl ?? "none"}`} item={item} onSave={save} onError={onError} />
        ))}
      </ul>
    </section>
  );
}

function MenuItemEditor({
  item,
  onSave,
  onError,
}: {
  item: MenuItem;
  onSave: (item: MenuItem, patch: Partial<MenuItem>) => Promise<void>;
  onError: (value: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [price, setPrice] = useState(String(item.unitPrice));
  const [savingPrice, setSavingPrice] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);

  async function savePrice() {
    const parsed = parseKrwInput(price);
    if (!parsed.ok) {
      onError(parsed.message);
      setPrice(String(item.unitPrice));
      return;
    }
    if (parsed.value === item.unitPrice) return;
    setSavingPrice(true);
    try {
      await onSave(item, { unitPrice: parsed.value });
    } finally {
      setSavingPrice(false);
    }
  }

  async function onPickPhoto(file: File | undefined) {
    if (!file) return;
    setPhotoBusy(true);
    onError("");
    try {
      const imageUrl = await compressMenuPhoto(file);
      await onSave(item, { imageUrl });
    } catch (err) {
      onError(err instanceof Error ? err.message : "사진을 올리지 못했습니다.");
    } finally {
      setPhotoBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <li className={`card-surface p-4 ${item.isSoldOut ? "bg-[#fff1ee]" : "bg-white"}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <CakeThumb name={item.name} imageUrl={item.imageUrl} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold">{item.name}</p>
              {item.isSoldOut ? (
                <span className="rounded-full bg-[#f3e4e4] px-2 py-0.5 text-xs font-bold text-[var(--color-strawberry)]">품절</span>
              ) : null}
            </div>
            <p className="text-sm text-[var(--color-cocoa)]">
              {item.category} · {item.unit} · 부가세 {item.vatRate === 0 ? "0%" : "10%"}
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-pressed={item.isSoldOut}
          onClick={() => onSave(item, { isSoldOut: !item.isSoldOut })}
          className={`min-h-12 min-w-[88px] rounded-full px-4 text-sm font-semibold ${
            item.isSoldOut ? "bg-[#f3e4e4] text-[var(--color-strawberry)]" : "bg-[#e7f0e2] text-[var(--color-sage)]"
          }`}
        >
          {item.isSoldOut ? "품절" : "판매중"}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`price-${item.id}`}>
          {item.name} 단가
        </label>
        <input
          id={`price-${item.id}`}
          inputMode="numeric"
          pattern="[0-9]*"
          value={price}
          onChange={(event) => setPrice(event.target.value.replace(/[^\d]/g, ""))}
          className="min-h-11 w-32 rounded-2xl border border-[var(--color-line-strong)] px-3 tabular"
        />
        <span className="text-sm text-[var(--color-muted)]">원</span>
        <button
          type="button"
          disabled={savingPrice}
          onClick={() => void savePrice()}
          className="min-h-11 rounded-2xl bg-[var(--color-espresso)] px-4 text-sm font-semibold text-white disabled:opacity-60"
        >
          {savingPrice ? "저장 중..." : "단가 저장"}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={(event) => void onPickPhoto(event.target.files?.[0])}
        />
        <button
          type="button"
          disabled={photoBusy}
          onClick={() => fileRef.current?.click()}
          className="min-h-11 rounded-2xl border border-[var(--color-line-strong)] bg-[var(--color-paper)] px-4 text-sm font-semibold disabled:opacity-60"
        >
          {photoBusy ? "사진 처리 중..." : item.imageUrl ? "사진 바꾸기" : "사진 올리기"}
        </button>
        {item.imageUrl ? (
          <button
            type="button"
            disabled={photoBusy}
            onClick={() => void onSave(item, { imageUrl: null })}
            className="min-h-11 rounded-2xl px-4 text-sm font-semibold text-[var(--color-strawberry)] disabled:opacity-60"
          >
            사진 삭제
          </button>
        ) : null}
      </div>
    </li>
  );
}

function DepositSettingsCard({
  settings,
  onSaved,
  onError,
  onNotice,
}: {
  settings: DepositSettings;
  onSaved: (settings: DepositSettings) => void;
  onError: (value: string) => void;
  onNotice: (value: string) => void;
}) {
  const showToast = useToast();
  const [bankName, setBankName] = useState(settings.bankName);
  const [accountNumber, setAccountNumber] = useState(settings.accountNumber);
  const [accountHolder, setAccountHolder] = useState(settings.accountHolder);
  const [guideNote, setGuideNote] = useState(settings.guideNote);
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    onError("");
    try {
      const result = await api<{ settings: DepositSettings }>("/api/admin/deposit-settings", {
        method: "PATCH",
        body: JSON.stringify({ bankName, accountNumber, accountHolder, guideNote }),
      });
      onSaved(result.settings);
      onNotice("입금 계좌를 저장했습니다.");
      showToast("입금 계좌를 저장했습니다.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "입금 계좌를 저장하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="card-surface space-y-3 p-4">
      <div>
        <h2 className="font-bold">입금 계좌 설정</h2>
        <p className="mt-1 text-sm text-[var(--color-cocoa)]">
          거래처가 선입금할 계좌입니다. 비워 두면 거래처 화면에 사장님께 확인하라는 안내가 표시됩니다.
        </p>
      </div>
      <label className="block text-sm font-semibold">
        은행명
        <input
          value={bankName}
          onChange={(event) => setBankName(event.target.value.slice(0, 40))}
          className="mt-2 min-h-12 w-full rounded-2xl border border-[var(--color-line-strong)] bg-white px-3"
        />
      </label>
      <label className="block text-sm font-semibold">
        계좌번호
        <input
          value={accountNumber}
          onChange={(event) => setAccountNumber(event.target.value.slice(0, 40))}
          inputMode="numeric"
          className="mt-2 min-h-12 w-full rounded-2xl border border-[var(--color-line-strong)] bg-white px-3"
        />
      </label>
      <label className="block text-sm font-semibold">
        예금주
        <input
          value={accountHolder}
          onChange={(event) => setAccountHolder(event.target.value.slice(0, 40))}
          className="mt-2 min-h-12 w-full rounded-2xl border border-[var(--color-line-strong)] bg-white px-3"
        />
      </label>
      <label className="block text-sm font-semibold">
        추가 안내
        <input
          value={guideNote}
          onChange={(event) => setGuideNote(event.target.value.slice(0, 200))}
          placeholder="예: 입금 시 카페명으로 입금해 주세요"
          className="mt-2 min-h-12 w-full rounded-2xl border border-[var(--color-line-strong)] bg-white px-3"
        />
      </label>
      <button
        type="submit"
        disabled={saving}
        className="min-h-12 w-full rounded-2xl bg-[var(--color-espresso)] font-semibold text-white disabled:opacity-60"
      >
        {saving ? "저장 중..." : "입금 계좌 저장"}
      </button>
    </form>
  );
}

function PartnerManager({
  partners,
  origin,
  onPartners,
  onReload,
  onError,
  onNotice,
}: {
  partners: PartnerRecord[];
  origin: string;
  onPartners: (partners: PartnerRecord[]) => void;
  onReload: () => Promise<void>;
  onError: (value: string) => void;
  onNotice: (value: string) => void;
}) {
  const showToast = useToast();
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState("");

  function sortPartners(next: PartnerRecord[]) {
    return [...next].sort((a, b) => a.name.localeCompare(b.name, "ko"));
  }

  async function addPartner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (adding) return;
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    setAdding(true);
    setFormError("");
    onError("");
    try {
      const created = await api<{ partner: PartnerRecord }>("/api/admin/partners", {
        method: "POST",
        cache: "no-store",
        body: JSON.stringify({ name: String(form.get("name")).trim(), code: String(form.get("code")).trim() }),
      });
      onPartners(sortPartners([...partners.filter((item) => item.id !== created.partner.id), created.partner]));
      formEl.reset();
      await onReload();
      setFormError("");
      onError("");
      onNotice("거래처가 추가되었습니다");
      showToast("거래처가 추가되었습니다");
    } catch (err) {
      const message = err instanceof Error ? err.message : "추가하지 못했습니다.";
      setFormError(message);
      onError(message);
    } finally {
      setAdding(false);
    }
  }

  async function changePin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    try {
      await api("/api/admin/pin", {
        method: "POST",
        body: JSON.stringify({
          currentPin: String(form.get("currentPin")),
          newPin: String(form.get("newPin")),
        }),
      });
      formEl.reset();
      setFormError("");
      onError("");
      onNotice("관리자 PIN을 변경했습니다.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "PIN을 바꾸지 못했습니다.");
    }
  }

  async function copyLink(partner: PartnerRecord) {
    if (!partner.code) {
      onError("이 거래처 코드가 저장되어 있지 않습니다. 새 코드를 입력한 뒤 다시 복사해 주세요.");
      return;
    }
    await navigator.clipboard.writeText(`${origin}/order?code=${partner.code}`);
    onNotice("전용 링크를 복사했습니다.");
    showToast("전용 링크를 복사했습니다. 카톡에 바로 붙여 넣으세요.");
  }

  return (
    <section className="space-y-4">
      <form onSubmit={addPartner} className="grid gap-3 card-surface p-4 md:grid-cols-3">
        <input name="name" required placeholder="거래처명" className="min-h-12 rounded-2xl border border-[var(--color-line-strong)] bg-white px-3" />
        <input name="code" required inputMode="numeric" maxLength={4} placeholder="코드 4자리" className="min-h-12 rounded-2xl border border-[var(--color-line-strong)] bg-white px-3" />
        <button
          type="submit"
          disabled={adding}
          className="min-h-12 rounded-2xl bg-[var(--color-espresso)] font-semibold text-white disabled:opacity-60"
        >
          {adding ? "추가 중..." : "거래처 추가"}
        </button>
      </form>
      {formError ? <p className="text-sm font-medium text-[var(--color-strawberry)]">{formError}</p> : null}

      <ul className="space-y-3">
        {partners.map((partner) => (
          <li key={partner.id} className="card-surface bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">{partner.name}</p>
                <p className="text-sm text-[var(--color-cocoa)]">
                  {partner.active ? "발주 가능" : "중지"}
                  {partner.code ? ` · 코드 ${partner.code}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => copyLink(partner)}
                  className="pressable min-h-11 rounded-2xl bg-[var(--color-amber)] px-3 text-sm font-semibold text-white"
                >
                  전용 링크 복사
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const updated = await api<{ partner: PartnerRecord }>(`/api/admin/partners/${partner.id}`, {
                        method: "PATCH",
                        cache: "no-store",
                        body: JSON.stringify({ active: !partner.active }),
                      });
                      onPartners(partners.map((item) => (item.id === updated.partner.id ? updated.partner : item)));
                      await onReload();
                      setFormError("");
                      onError("");
                    } catch (err) {
                      onError(err instanceof Error ? err.message : "상태를 바꾸지 못했습니다.");
                    }
                  }}
                  className="min-h-11 rounded-full bg-[var(--color-paper)] px-4 text-sm font-medium"
                >
                  {partner.active ? "중지" : "다시 사용"}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDeleteId(partner.id)}
                  className="min-h-11 rounded-full px-4 text-sm font-semibold text-[var(--color-strawberry)]"
                >
                  삭제
                </button>
              </div>
            </div>
            {pendingDeleteId === partner.id ? (
              <div className="mt-3 rounded-2xl bg-[var(--color-highlight)] p-3">
                <p className="text-sm font-semibold">&quot;{partner.name}&quot; 거래처를 삭제할까요?</p>
                <p className="mt-1 text-sm text-[var(--color-cocoa)]">주문 내역이 없으면 목록에서 바로 지워집니다.</p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingDeleteId(null)}
                    className="min-h-11 flex-1 rounded-2xl bg-white text-sm font-semibold"
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const result = await api<{ deleted: boolean; partner?: PartnerRecord; message?: string }>(
                          `/api/admin/partners/${partner.id}`,
                          {
                            method: "DELETE",
                            cache: "no-store",
                          },
                        );
                        setPendingDeleteId(null);
                        if (result.deleted) {
                          onPartners(partners.filter((item) => item.id !== partner.id));
                        } else if (result.partner) {
                          onPartners(partners.map((item) => (item.id === result.partner?.id ? result.partner : item)));
                        }
                        await onReload();
                        const message = result.message || (result.deleted ? "거래처를 삭제했습니다." : "거래처를 비활성 처리했습니다.");
                        setFormError("");
                        onError("");
                        onNotice(message);
                        showToast(message);
                      } catch (err) {
                        onError(err instanceof Error ? err.message : "삭제하지 못했습니다.");
                      }
                    }}
                    className="min-h-11 flex-1 rounded-2xl bg-[var(--color-strawberry)] text-sm font-semibold text-white"
                  >
                    삭제
                  </button>
                </div>
              </div>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <input
                defaultValue={partner.name}
                className="min-h-11 flex-1 rounded-2xl border border-[var(--color-line-strong)] px-3"
                onBlur={async (event) => {
                  const nextName = event.target.value.trim();
                  if (!nextName || nextName === partner.name) return;
                  try {
                    const updated = await api<{ partner: PartnerRecord }>(`/api/admin/partners/${partner.id}`, {
                      method: "PATCH",
                      cache: "no-store",
                      body: JSON.stringify({ name: nextName }),
                    });
                    onPartners(sortPartners(partners.map((item) => (item.id === updated.partner.id ? updated.partner : item))));
                    await onReload();
                    setFormError("");
                    onError("");
                  } catch (err) {
                    event.target.value = partner.name;
                    onError(err instanceof Error ? err.message : "이름을 바꾸지 못했습니다.");
                  }
                }}
              />
              <input
                inputMode="numeric"
                maxLength={4}
                placeholder="새 코드"
                className="min-h-11 w-28 rounded-2xl border border-[var(--color-line-strong)] px-3"
                onBlur={async (event) => {
                  if (!/^\d{4}$/.test(event.target.value)) return;
                  try {
                    const updated = await api<{ partner: PartnerRecord }>(`/api/admin/partners/${partner.id}`, {
                      method: "PATCH",
                      cache: "no-store",
                      body: JSON.stringify({ code: event.target.value }),
                    });
                    event.target.value = "";
                    onPartners(partners.map((item) => (item.id === updated.partner.id ? updated.partner : item)));
                    await onReload();
                    setFormError("");
                    onError("");
                    onNotice("발주 코드를 변경했습니다.");
                  } catch (err) {
                    onError(err instanceof Error ? err.message : "코드를 바꾸지 못했습니다.");
                  }
                }}
              />
            </div>
          </li>
        ))}
      </ul>

      <form onSubmit={changePin} className="card-surface p-4">
        <h2 className="font-bold">관리자 PIN 변경</h2>
        <p className="mt-1 text-sm text-[var(--color-cocoa)]">데모 PIN 0000은 설정에서 바로 바꿀 수 있습니다.</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <input name="currentPin" required inputMode="numeric" placeholder="현재 PIN" className="min-h-12 rounded-2xl border border-[var(--color-line-strong)] bg-white px-3" />
          <input name="newPin" required inputMode="numeric" placeholder="새 PIN" className="min-h-12 rounded-2xl border border-[var(--color-line-strong)] bg-white px-3" />
          <button type="submit" className="min-h-12 rounded-2xl bg-[var(--color-espresso)] font-semibold text-white">
            PIN 변경
          </button>
        </div>
      </form>
    </section>
  );
}
