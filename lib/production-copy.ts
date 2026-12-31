import type { DailySummary } from "./types";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

function formatSheetDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day, 3, 0, 0));
  return `${isoDate} (${WEEKDAYS[utc.getUTCDay()]})`;
}

function formatSheetAmount(amount: number): string {
  return `${new Intl.NumberFormat("ko-KR").format(amount)}원`;
}

export function formatProductionSheetCopy(
  summary: Pick<DailySummary, "date" | "production" | "cakePans" | "cookieCount" | "orderCount" | "grandTotal">,
): string {
  const itemLines = summary.production
    .filter((row) => row.quantity > 0)
    .map((row) => `${row.name} ${row.quantity}${row.unit}`);

  return [
    `[${formatSheetDate(summary.date)} 생산표]`,
    ...itemLines,
    `케이크 총 ${summary.cakePans}판 · 쿠키 ${summary.cookieCount}개`,
    `발주 ${summary.orderCount}건`,
    `최종 합계 ${formatSheetAmount(summary.grandTotal)}`,
  ].join("\n");
}
