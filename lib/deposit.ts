import type { OrderRecord, OrderStatus } from "@/lib/types";

export const STATUS_AWAITING_DEPOSIT = "입금 대기" as const;
export const STATUS_RECEIVED = "접수됨" as const;
export const STATUS_CONFIRMED = "확인완료" as const;
export const STATUS_DELIVERED = "납품완료" as const;
export const STATUS_CANCELED = "취소" as const;

export const CONFIRMED_LEDGER_STATUSES: OrderStatus[] = [STATUS_RECEIVED, STATUS_CONFIRMED, STATUS_DELIVERED];

export const PARTNER_CANCELABLE_STATUSES: OrderStatus[] = [
  STATUS_AWAITING_DEPOSIT,
  STATUS_RECEIVED,
  STATUS_CONFIRMED,
];

export const PARTNER_EDITABLE_STATUSES: OrderStatus[] = [STATUS_AWAITING_DEPOSIT, STATUS_RECEIVED];

export const OPEN_ORDER_STATUSES: OrderStatus[] = [STATUS_AWAITING_DEPOSIT, STATUS_RECEIVED];

export function isAwaitingDeposit(status: string): boolean {
  return status === STATUS_AWAITING_DEPOSIT;
}

export function isCanceled(status: string): boolean {
  return status === STATUS_CANCELED;
}

export function isConfirmedLedgerStatus(status: string): boolean {
  return (CONFIRMED_LEDGER_STATUSES as string[]).includes(status);
}

export function isPartnerCancelable(status: string): boolean {
  return (PARTNER_CANCELABLE_STATUSES as string[]).includes(status);
}

export function isPartnerEditable(status: string): boolean {
  return (PARTNER_EDITABLE_STATUSES as string[]).includes(status);
}

export function orderStatusLabel(
  order: Pick<OrderRecord, "status" | "depositReportedAt" | "depositConfirmedAt">,
): string {
  if (order.status === STATUS_CANCELED) return "취소됨";
  if (order.status === STATUS_AWAITING_DEPOSIT) {
    return order.depositReportedAt ? "입금 확인 중" : "입금 대기";
  }
  if (order.depositConfirmedAt && order.status === STATUS_CONFIRMED) return "발주 확정";
  return order.status;
}

export function formatDepositAccountCopy(settings: {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}): string {
  return [settings.bankName, settings.accountNumber, settings.accountHolder].filter(Boolean).join(" ");
}

export function hasDepositAccount(settings: {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}): boolean {
  return Boolean(settings.bankName.trim() && settings.accountNumber.trim() && settings.accountHolder.trim());
}
