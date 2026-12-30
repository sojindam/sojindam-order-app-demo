const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

export function formatKRW(amount: number): string {
  return `${new Intl.NumberFormat("ko-KR").format(amount)}원`;
}

const ITEM_CATEGORY_ORDER = ["딸기", "일반", "1호", "쿠키"];

export function sortOrderItems<T extends { category: string; name: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const categoryDelta =
      (ITEM_CATEGORY_ORDER.indexOf(a.category) === -1 ? 99 : ITEM_CATEGORY_ORDER.indexOf(a.category)) -
      (ITEM_CATEGORY_ORDER.indexOf(b.category) === -1 ? 99 : ITEM_CATEGORY_ORDER.indexOf(b.category));
    if (categoryDelta !== 0) return categoryDelta;
    return a.name.localeCompare(b.name, "ko");
  });
}

export function formatOrderItemSummary(items: Array<{ name: string; quantity: number; unit: string }>): string {
  return items.map((item) => `${item.name} ${item.quantity}${item.unit}`).join(" · ");
}

export function formatNumber(amount: number): string {
  return new Intl.NumberFormat("ko-KR").format(amount);
}

export function seoulNowParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")),
    minute: Number(get("minute")),
  };
}

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utc = Date.UTC(year, month - 1, day + days);
  const next = new Date(utc);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, "0");
  const d = String(next.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function weekdayKo(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day, 3, 0, 0));
  return WEEKDAYS[utc.getUTCDay()];
}

export function formatDeliveryDate(isoDate: string): string {
  return `${isoDate} (${weekdayKo(isoDate)})`;
}

export function todaySeoul(): string {
  return seoulNowParts().date;
}

export function tomorrowSeoul(): string {
  return addDays(todaySeoul(), 1);
}

export function isPastDeliveryDate(deliveryDate: string, now = new Date()): boolean {
  return deliveryDate < seoulNowParts(now).date;
}

export function isTooSoonPartnerDeliveryDate(deliveryDate: string, now = new Date()): boolean {
  return deliveryDate <= seoulNowParts(now).date;
}

export function currentMonthSeoul(): string {
  return seoulNowParts().date.slice(0, 7);
}

export function formatKstDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export const DEFAULT_ORDER_CUTOFF = "15:00";

export function parseCutoffHour(cutoff = DEFAULT_ORDER_CUTOFF): number {
  const hour = Number(cutoff.split(":")[0]);
  return Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : 15;
}

export function formatCutoffLabel(cutoff = DEFAULT_ORDER_CUTOFF): string {
  const hour = parseCutoffHour(cutoff);
  if (hour === 0) return "오전 12시";
  if (hour < 12) return `오전 ${hour}시`;
  if (hour === 12) return "오후 12시";
  return `오후 ${hour - 12}시`;
}

export function isPastCutoff(deliveryDate: string, now = new Date(), cutoff = DEFAULT_ORDER_CUTOFF): boolean {
  const cutoffDate = addDays(deliveryDate, -1);
  const { date, hour } = seoulNowParts(now);
  if (date > cutoffDate) return true;
  if (date < cutoffDate) return false;
  return hour >= parseCutoffHour(cutoff);
}

export function monthRange(month: string): { start: string; end: string } {
  const [year, mon] = month.split("-").map(Number);
  const start = `${month}-01`;
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const end = `${month}-${String(lastDay).padStart(2, "0")}`;
  return { start, end };
}
