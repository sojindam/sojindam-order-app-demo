import "server-only";
import { getMenuItem } from "@/lib/db";
import { buildOrderLines } from "@/lib/pricing";
import type { MenuItem, OrderLine, OrderTotals } from "@/lib/types";

export async function resolveOrderItems(
  items: Array<{ menuItemId: string; quantity: number }>,
  options?: { allowUnavailable?: boolean },
): Promise<{ ok: true; lines: OrderLine[]; totals: OrderTotals } | { ok: false; message: string }> {
  const merged = new Map<string, number>();
  for (const item of items) {
    merged.set(item.menuItemId, (merged.get(item.menuItemId) ?? 0) + item.quantity);
  }

  const selected: Array<{ menuItem: MenuItem; quantity: number }> = [];
  const soldOutNames: string[] = [];
  for (const [menuItemId, quantity] of merged) {
    if (quantity <= 0) continue;
    const menuItem = await getMenuItem(menuItemId);
    if (!menuItem || !menuItem.available) {
      return { ok: false, message: "메뉴에 없는 품목이 있습니다." };
    }
    if (menuItem.isSoldOut && !options?.allowUnavailable) {
      soldOutNames.push(menuItem.name);
      continue;
    }
    selected.push({ menuItem, quantity });
  }

  if (soldOutNames.length > 0) {
    return {
      ok: false,
      message: `현재 품절된 메뉴가 포함되어 발주할 수 없습니다: ${soldOutNames.join(", ")}`,
    };
  }

  if (selected.length === 0) {
    return { ok: false, message: "수량을 1개 이상 선택해 주세요." };
  }

  return { ok: true, ...buildOrderLines(selected) };
}
