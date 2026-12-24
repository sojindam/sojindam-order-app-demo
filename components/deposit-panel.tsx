"use client";

import { useState } from "react";
import { useToast } from "@/components/toast";
import { api } from "@/lib/client";
import {
  formatDepositAccountCopy,
  hasDepositAccount,
  isAwaitingDeposit,
  orderStatusLabel,
} from "@/lib/deposit";
import { formatKRW } from "@/lib/format";
import type { DepositSettings, OrderRecord } from "@/lib/types";

export function DepositStatusBadge({ order }: { order: OrderRecord }) {
  const label = orderStatusLabel(order);
  const awaiting = isAwaitingDeposit(order.status);
  const reported = awaiting && Boolean(order.depositReportedAt);
  const canceled = order.status === "취소";
  return (
    <span
      className={`rounded-full px-3 py-1 text-xs font-semibold ${
        canceled
          ? "bg-[#f8e4e4] text-[var(--color-strawberry)]"
          : reported
            ? "bg-[var(--color-highlight)] text-[var(--color-amber-dark)]"
            : awaiting
              ? "bg-[#fff4e8] text-[var(--color-amber-dark)]"
              : "bg-white"
      }`}
    >
      {label}
    </span>
  );
}

export function DepositPanel({
  order,
  deposit,
  onOrder,
}: {
  order: OrderRecord;
  deposit: DepositSettings;
  onOrder?: (order: OrderRecord) => void;
}) {
  const showToast = useToast();
  const [busy, setBusy] = useState(false);
  const [depositorName, setDepositorName] = useState(order.depositDepositorName || order.partnerName);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const awaiting = isAwaitingDeposit(order.status);
  const reported = Boolean(order.depositReportedAt);
  const accountReady = hasDepositAccount(deposit);

  if (!awaiting) {
    return null;
  }

  async function copyAmount() {
    await navigator.clipboard.writeText(String(order.grandTotal));
    setCopiedAmount(true);
    showToast("입금 금액을 복사했습니다.");
    window.setTimeout(() => setCopiedAmount(false), 1600);
  }

  async function copyAccount() {
    await navigator.clipboard.writeText(formatDepositAccountCopy(deposit));
    setCopiedAccount(true);
    showToast("입금 계좌를 복사했습니다.");
    window.setTimeout(() => setCopiedAccount(false), 1600);
  }

  async function reportDeposit() {
    setBusy(true);
    try {
      const result = await api<{ order: OrderRecord }>(`/api/orders/${order.id}/deposit`, {
        method: "POST",
        body: JSON.stringify({ depositorName: depositorName.trim() || order.partnerName }),
      });
      onOrder?.(result.order);
      showToast(reported ? "입금 확인을 다시 요청했습니다." : "입금했다고 알렸습니다.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "입금 알림을 보내지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-4 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper)] p-4">
      <p className="text-sm font-semibold text-[var(--color-espresso)]">선입금 안내</p>
      <p className="mt-1 text-sm text-[var(--color-cocoa)]">입금 확인 후 발주가 확정됩니다.</p>
      <div className="mt-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-[var(--color-muted)]">입금하실 금액</p>
          <p className="text-lg font-bold tabular">{formatKRW(order.grandTotal)}</p>
        </div>
        <button
          type="button"
          onClick={() => void copyAmount()}
          className="min-h-11 rounded-2xl border border-[var(--color-line)] bg-white px-3 text-sm font-semibold"
        >
          {copiedAmount ? "복사됨" : "금액 복사"}
        </button>
      </div>
      {accountReady ? (
        <div className="mt-3 rounded-2xl bg-white px-3 py-3 text-sm">
          <p>
            {deposit.bankName} {deposit.accountNumber}
          </p>
          <p className="text-[var(--color-cocoa)]">예금주 {deposit.accountHolder}</p>
          {deposit.guideNote ? <p className="mt-1 text-[var(--color-muted)]">{deposit.guideNote}</p> : null}
          <button
            type="button"
            onClick={() => void copyAccount()}
            className="mt-3 min-h-11 w-full rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper)] text-sm font-semibold"
          >
            {copiedAccount ? "복사됨" : "계좌 복사"}
          </button>
        </div>
      ) : (
        <p className="mt-3 rounded-2xl bg-[var(--color-highlight)] px-3 py-2 text-sm text-[var(--color-cocoa)]">
          입금 계좌는 사장님께 확인 후 입금해 주세요.
        </p>
      )}
      {awaiting ? (
        <>
          <label className="mt-3 block text-sm font-semibold" htmlFor={`depositor-${order.id}`}>
            입금자명
          </label>
          <input
            id={`depositor-${order.id}`}
            value={depositorName}
            maxLength={40}
            onChange={(event) => setDepositorName(event.target.value.slice(0, 40))}
            className="mt-2 min-h-12 w-full rounded-2xl border border-[var(--color-line-strong)] bg-white px-4 text-base"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void reportDeposit()}
            className="pressable mt-3 min-h-12 w-full rounded-2xl bg-[var(--color-amber)] text-base font-semibold text-white disabled:opacity-60"
          >
            {busy ? "알리는 중..." : reported ? "입금 확인 중 (다시 알림/수정)" : "입금했어요"}
          </button>
        </>
      ) : null}
    </section>
  );
}
