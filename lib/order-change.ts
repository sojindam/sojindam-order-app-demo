import type { OrderRecord } from "@/lib/types";

export function orderContentsChanged(
  before: Pick<OrderRecord, "deliveryDate" | "items">,
  after: Pick<OrderRecord, "deliveryDate" | "items">,
): boolean {
  if (before.deliveryDate !== after.deliveryDate) return true;
  const beforeItems = [...before.items]
    .map((item) => `${item.menuItemId}:${item.quantity}`)
    .sort()
    .join("|");
  const afterItems = [...after.items]
    .map((item) => `${item.menuItemId}:${item.quantity}`)
    .sort()
    .join("|");
  return beforeItems !== afterItems;
}
