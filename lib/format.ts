const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

export function formatKRW(amount: number): string {
  return `${new Intl.NumberFormat("ko-KR").format(amount)}원`;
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

export function tomorrowSeoul(): string {
  return addDays(seoulNowParts().date, 1);
}

export function currentMonthSeoul(): string {
  return seoulNowParts().date.slice(0, 7);
}

export function isPastCutoff(deliveryDate: string, now = new Date()): boolean {
  const cutoffDate = addDays(deliveryDate, -1);
  const { date, hour } = seoulNowParts(now);
  if (date > cutoffDate) return true;
  if (date < cutoffDate) return false;
  return hour >= 18;
}

export function monthRange(month: string): { start: string; end: string } {
  const [year, mon] = month.split("-").map(Number);
  const start = `${month}-01`;
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const end = `${month}-${String(lastDay).padStart(2, "0")}`;
  return { start, end };
}
