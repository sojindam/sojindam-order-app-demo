import "server-only";
import { getMenuItem } from "@/lib/db";
import { buildOrderLines } from "@/lib/pricing";
import type { MenuItem, OrderLine, OrderTotals } from "@/lib/types";

export function resolveOrderItems(
  items: Array<{ menuItemId: string; quantity: number }>,
  options?: { allowUnavailable?: boolean },
): { ok: true; lines: OrderLine[]; totals: OrderTotals } | { ok: false; message: string } {
  const merged = new Map<string, number>();
  for (const item of items) {
    merged.set(item.menuItemId, (merged.get(item.menuItemId) ?? 0) + item.quantity);
  }

  const selected: Array<{ menuItem: MenuItem; quantity: number }> = [];
  for (const [menuItemId, quantity] of merged) {
    if (quantity <= 0) continue;
    const menuItem = getMenuItem(menuItemId);
    if (!menuItem) {
      return { ok: false, message: "메뉴에 없는 품목이 있습니다." };
    }
    if (!menuItem.available && !options?.allowUnavailable) {
      return { ok: false, message: `${menuItem.name}은(는) 현재 품절입니다.` };
    }
    selected.push({ menuItem, quantity });
  }

  if (selected.length === 0) {
    return { ok: false, message: "수량을 1개 이상 선택해 주세요." };
  }

  return { ok: true, ...buildOrderLines(selected) };
}
