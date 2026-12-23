"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { AdminAlerts } from "@/components/admin-alerts";
import { AdminNotificationSettings } from "@/components/admin-notification-settings";
import { api } from "@/lib/client";
import { currentMonthSeoul, formatDeliveryDate, formatKRW, tomorrowSeoul } from "@/lib/format";
import type { DailySummary, MenuItem, MonthlySettlement, NotificationRecord, OrderStatus, PartnerRecord } from "@/lib/types";

type Tab = "daily" | "settle" | "menu" | "partners" | "alerts";

const STATUSES: OrderStatus[] = ["접수됨", "확인완료", "납품완료", "취소"];

export function AdminApp() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("daily");
  const [date, setDate] = useState(tomorrowSeoul());
  const [month, setMonth] = useState(currentMonthSeoul());
  const [summary, setSummary] = useState<DailySummary | null>(null);
  const [settlement, setSettlement] = useState<MonthlySettlement | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [partners, setPartners] = useState<PartnerRecord[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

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

  async function loadSettle(nextMonth = month) {
    const data = await api<{ settlement: MonthlySettlement }>(`/api/admin/settlement?month=${nextMonth}`);
    setSettlement(data.settlement);
  }

  async function loadMenu() {
    const data = await api<{ items: MenuItem[] }>("/api/admin/menu");
    setMenu(data.items);
  }

  async function loadPartners() {
    const data = await api<{ partners: PartnerRecord[] }>("/api/admin/partners");
    setPartners(data.partners);
  }

  useEffect(() => {
    ensureAdmin()
      .then((ok) => {
        if (!ok) return;
        return Promise.all([loadDaily(), loadSettle(), loadMenu(), loadPartners()]);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "불러오지 못했습니다."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const origin = useMemo(() => (typeof window === "undefined" ? "" : window.location.origin), []);

  async function changeStatus(orderId: string, status: OrderStatus) {
    setError("");
    try {
      await api(`/api/admin/orders/${orderId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await loadDaily();
      await loadSettle();
    } catch (err) {
      setError(err instanceof Error ? err.message : "상태를 바꾸지 못했습니다.");
    }
  }

  async function downloadCsv() {
    const response = await fetch(`/api/admin/settlement/csv?month=${month}`, { credentials: "include" });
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
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/admin/login");
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-5xl px-4 py-5">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[var(--color-amber-dark)]">소진담 서산점</p>
            <h1 className="text-2xl font-bold">사장님 관리</h1>
          </div>
          <button type="button" onClick={logout} className="min-h-11 rounded-full bg-white px-4 text-sm font-medium">
            나가기
          </button>
        </div>
        <AdminAlerts
          onLiveEvent={(notification: NotificationRecord) => {
            if (notification.deliveryDate === date) {
              loadDaily(date).catch(() => undefined);
            }
            if (notification.deliveryDate.startsWith(month)) {
              loadSettle(month).catch(() => undefined);
            }
          }}
        />
      </header>

      <div className="mt-4 flex flex-wrap gap-2">
        {[
          ["daily", "일별 발주"],
          ["settle", "월별 정산"],
          ["menu", "메뉴 관리"],
          ["partners", "거래처·PIN"],
          ["alerts", "알림 설정"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id as Tab)}
            className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-medium ${
              tab === id ? "bg-[var(--color-espresso)] text-white" : "bg-white"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error ? <p className="mt-3 text-sm text-[var(--color-strawberry)]">{error}</p> : null}
      {notice ? <p className="mt-3 text-sm text-[var(--color-sage)]">{notice}</p> : null}

      {tab === "daily" ? (
        <section className="mt-5 space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm font-semibold">
              납품일
              <input
                type="date"
                value={date}
                onChange={async (event) => {
                  setDate(event.target.value);
                  await loadDaily(event.target.value);
                }}
                lang="ko"
                className="mt-2 block min-h-12 rounded-2xl border border-[var(--color-line)] bg-white px-4"
              />
            </label>
            <p className="pb-3 text-sm text-[var(--color-cocoa)]">{formatDeliveryDate(date)}</p>
          </div>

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

              <div className="rounded-[24px] border border-[var(--color-line)] bg-[var(--color-paper)] p-4">
                <h2 className="text-lg font-bold">제과실 생산 집계표</h2>
                {summary.production.length === 0 ? (
                  <p className="mt-3 text-sm text-[var(--color-cocoa)]">이 날짜에 생산할 품목이 없습니다.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-[var(--color-line)]">
                    {summary.production.map((row) => (
                      <li key={row.menuItemId} className="flex items-center justify-between py-2 text-sm">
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

              <div className="space-y-3">
                {summary.orders.map((order) => (
                  <article key={order.id} className="rounded-[22px] border border-[var(--color-line)] bg-white p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-semibold">{order.partnerName}</h3>
                        <p className="text-sm text-[var(--color-cocoa)]">
                          케이크 {order.cakePans}판 · 쿠키 {order.cookieCount}개 · {formatKRW(order.grandTotal)}
                        </p>
                      </div>
                      <select
                        value={order.status}
                        onChange={(event) => changeStatus(order.id, event.target.value as OrderStatus)}
                        className="min-h-11 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper)] px-3 text-sm"
                      >
                        {STATUSES.map((status) => (
                          <option key={status}>{status}</option>
                        ))}
                      </select>
                    </div>
                    <ul className="mt-2 text-sm text-[var(--color-cocoa)]">
                      {order.items.map((item) => (
                        <li key={item.menuItemId}>
                          {item.name} {item.quantity}
                          {item.unit}
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            </>
          ) : null}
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
                className="mt-2 block min-h-12 rounded-2xl border border-[var(--color-line)] bg-white px-4"
              />
            </label>
            <button
              type="button"
              onClick={downloadCsv}
              className="min-h-12 rounded-2xl bg-[var(--color-amber)] px-4 text-sm font-semibold text-white"
            >
              CSV 다운로드
            </button>
          </div>
          {settlement ? (
            <>
            <div className="space-y-3 md:hidden">
              {settlement.rows.map((row) => (
                <article key={row.partnerId} className="rounded-[22px] border border-[var(--color-line)] bg-white p-4">
                  <h3 className="font-semibold">{row.partnerName}</h3>
                  <p className="mt-1 text-sm text-[var(--color-cocoa)]">
                    {row.orderCount}건 · 케이크 {row.cakePans}판 · 쿠키 {row.cookieCount}개
                  </p>
                  <dl className="mt-3 space-y-1 text-sm">
                    <div className="flex justify-between"><dt>공급가액</dt><dd className="tabular">{formatKRW(row.supplyAmount)}</dd></div>
                    <div className="flex justify-between"><dt>부가세</dt><dd className="tabular">{formatKRW(row.vatAmount)}</dd></div>
                    <div className="flex justify-between font-bold"><dt>합계</dt><dd className="tabular">{formatKRW(row.grandTotal)}</dd></div>
                  </dl>
                </article>
              ))}
              <article className="rounded-[22px] border border-[var(--color-line)] bg-[var(--color-paper)] p-4">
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
            <div className="hidden overflow-x-auto rounded-[24px] border border-[var(--color-line)] bg-white md:block">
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
                    <tr key={row.partnerId} className="border-t border-[var(--color-line)]">
                      <td className="px-3 py-3">{row.partnerName}</td>
                      <td className="px-3 py-3 tabular">{row.orderCount}</td>
                      <td className="px-3 py-3 tabular">{row.cakePans}판</td>
                      <td className="px-3 py-3 tabular">{row.cookieCount}개</td>
                      <td className="px-3 py-3 tabular">{formatKRW(row.supplyAmount)}</td>
                      <td className="px-3 py-3 tabular">{formatKRW(row.vatAmount)}</td>
                      <td className="px-3 py-3 tabular">{formatKRW(row.grandTotal)}</td>
                    </tr>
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
            </>
          ) : null}
        </section>
      ) : null}

      {tab === "menu" ? <MenuManager menu={menu} onReload={loadMenu} onError={setError} onNotice={setNotice} /> : null}
      {tab === "partners" ? (
        <PartnerManager
          partners={partners}
          origin={origin}
          onReload={loadPartners}
          onError={setError}
          onNotice={setNotice}
        />
      ) : null}

      {tab === "alerts" ? <AdminNotificationSettings onError={setError} onNotice={setNotice} /> : null}
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[20px] border border-[var(--color-line)] bg-[var(--color-paper)] p-4">
      <p className="text-xs text-[var(--color-muted)]">{label}</p>
      <p className="mt-1 text-lg font-bold tabular">{value}</p>
    </div>
  );
}

function MenuManager({
  menu,
  onReload,
  onError,
  onNotice,
}: {
  menu: MenuItem[];
  onReload: () => Promise<void>;
  onError: (value: string) => void;
  onNotice: (value: string) => void;
}) {
  async function save(item: MenuItem, patch: Partial<MenuItem>) {
    onError("");
    try {
      await api(`/api/admin/menu/${item.id}`, { method: "PATCH", body: JSON.stringify(patch) });
      await onReload();
      onNotice("메뉴를 저장했습니다.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "저장하지 못했습니다.");
    }
  }

  async function addItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const unit = String(form.get("unit")) as "판" | "개";
    try {
      await api("/api/admin/menu", {
        method: "POST",
        body: JSON.stringify({
          name: String(form.get("name")),
          category: String(form.get("category")),
          unitPrice: Number(form.get("unitPrice")),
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
    <section className="mt-5 space-y-4">
      <form onSubmit={addItem} className="grid gap-3 rounded-[24px] border border-[var(--color-line)] bg-[var(--color-paper)] p-4 md:grid-cols-5">
        <input name="name" required placeholder="품목명" className="min-h-12 rounded-2xl border border-[var(--color-line)] bg-white px-3" />
        <input name="category" required placeholder="분류" className="min-h-12 rounded-2xl border border-[var(--color-line)] bg-white px-3" />
        <input name="unitPrice" required type="number" placeholder="단가" className="min-h-12 rounded-2xl border border-[var(--color-line)] bg-white px-3" />
        <select name="unit" className="min-h-12 rounded-2xl border border-[var(--color-line)] bg-white px-3">
          <option value="판">판</option>
          <option value="개">개</option>
        </select>
        <button type="submit" className="min-h-12 rounded-2xl bg-[var(--color-espresso)] font-semibold text-white">
          메뉴 추가
        </button>
      </form>
      <ul className="space-y-3">
        {menu.map((item) => (
          <li key={item.id} className="rounded-[22px] border border-[var(--color-line)] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">{item.name}</p>
                <p className="text-sm text-[var(--color-cocoa)]">
                  {item.category} · {item.unit} · 부가세 {item.vatRate === 0 ? "0%" : "10%"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => save(item, { available: !item.available })}
                className={`min-h-11 rounded-full px-4 text-sm font-semibold ${
                  item.available ? "bg-[#e7f0e2] text-[var(--color-sage)]" : "bg-[#f3e4e4] text-[var(--color-strawberry)]"
                }`}
              >
                {item.available ? "판매중" : "품절"}
              </button>
            </div>
            <div className="mt-3 flex gap-2">
              <input
                type="number"
                defaultValue={item.unitPrice}
                className="min-h-11 w-36 rounded-2xl border border-[var(--color-line)] px-3 tabular"
                onBlur={(event) => {
                  const unitPrice = Number(event.target.value);
                  if (unitPrice !== item.unitPrice) save(item, { unitPrice });
                }}
              />
              <span className="self-center text-sm text-[var(--color-muted)]">원</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PartnerManager({
  partners,
  origin,
  onReload,
  onError,
  onNotice,
}: {
  partners: PartnerRecord[];
  origin: string;
  onReload: () => Promise<void>;
  onError: (value: string) => void;
  onNotice: (value: string) => void;
}) {
  async function addPartner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await api("/api/admin/partners", {
        method: "POST",
        body: JSON.stringify({ name: String(form.get("name")), code: String(form.get("code")) }),
      });
      event.currentTarget.reset();
      await onReload();
      onNotice("거래처를 추가했습니다.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "추가하지 못했습니다.");
    }
  }

  async function changePin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await api("/api/admin/pin", {
        method: "POST",
        body: JSON.stringify({
          currentPin: String(form.get("currentPin")),
          newPin: String(form.get("newPin")),
        }),
      });
      event.currentTarget.reset();
      onNotice("관리자 PIN을 변경했습니다.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "PIN을 바꾸지 못했습니다.");
    }
  }

  return (
    <section className="mt-5 space-y-4">
      <form onSubmit={addPartner} className="grid gap-3 rounded-[24px] border border-[var(--color-line)] bg-[var(--color-paper)] p-4 md:grid-cols-3">
        <input name="name" required placeholder="거래처명" className="min-h-12 rounded-2xl border border-[var(--color-line)] bg-white px-3" />
        <input name="code" required inputMode="numeric" maxLength={4} placeholder="코드 4자리" className="min-h-12 rounded-2xl border border-[var(--color-line)] bg-white px-3" />
        <button type="submit" className="min-h-12 rounded-2xl bg-[var(--color-espresso)] font-semibold text-white">
          거래처 추가
        </button>
      </form>

      <ul className="space-y-3">
        {partners.map((partner) => (
          <li key={partner.id} className="rounded-[22px] border border-[var(--color-line)] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">{partner.name}</p>
                <p className="text-sm text-[var(--color-cocoa)]">{partner.active ? "발주 가능" : "중지"}</p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await api(`/api/admin/partners/${partner.id}`, {
                    method: "PATCH",
                    body: JSON.stringify({ active: !partner.active }),
                  });
                  await onReload();
                }}
                className="min-h-11 rounded-full bg-[var(--color-paper)] px-4 text-sm font-medium"
              >
                {partner.active ? "중지" : "다시 사용"}
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <input
                defaultValue={partner.name}
                className="min-h-11 flex-1 rounded-2xl border border-[var(--color-line)] px-3"
                onBlur={async (event) => {
                  if (event.target.value !== partner.name) {
                    await api(`/api/admin/partners/${partner.id}`, {
                      method: "PATCH",
                      body: JSON.stringify({ name: event.target.value }),
                    });
                    await onReload();
                  }
                }}
              />
              <input
                inputMode="numeric"
                maxLength={4}
                placeholder="새 코드"
                className="min-h-11 w-28 rounded-2xl border border-[var(--color-line)] px-3"
                onBlur={async (event) => {
                  if (/^\d{4}$/.test(event.target.value)) {
                    await api(`/api/admin/partners/${partner.id}`, {
                      method: "PATCH",
                      body: JSON.stringify({ code: event.target.value }),
                    });
                    event.target.value = "";
                    onNotice("발주 코드를 변경했습니다.");
                  }
                }}
              />
              <button
                type="button"
                onClick={async () => {
                  const code = prompt("이 거래처의 4자리 발주 코드를 입력하면 바로가기 링크를 복사합니다.");
                  if (!code) return;
                  await navigator.clipboard.writeText(`${origin}/order?code=${code}`);
                  onNotice("발주 링크를 복사했습니다.");
                }}
                className="min-h-11 rounded-2xl bg-[var(--color-amber)] px-3 text-sm font-semibold text-white"
              >
                발주 링크 복사
              </button>
            </div>
          </li>
        ))}
      </ul>

      <form onSubmit={changePin} className="rounded-[24px] border border-[var(--color-line)] bg-[var(--color-paper)] p-4">
        <h2 className="font-bold">관리자 PIN 변경</h2>
        <p className="mt-1 text-sm text-[var(--color-cocoa)]">데모 PIN 0000은 설정에서 바로 바꿀 수 있습니다.</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <input name="currentPin" required inputMode="numeric" placeholder="현재 PIN" className="min-h-12 rounded-2xl border border-[var(--color-line)] bg-white px-3" />
          <input name="newPin" required inputMode="numeric" placeholder="새 PIN" className="min-h-12 rounded-2xl border border-[var(--color-line)] bg-white px-3" />
          <button type="submit" className="min-h-12 rounded-2xl bg-[var(--color-espresso)] font-semibold text-white">
            PIN 변경
          </button>
        </div>
      </form>
    </section>
  );
}
