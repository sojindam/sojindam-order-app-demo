import type { MenuItem, OrderLine, OrderTotals } from "@/lib/types";

export function lineAmounts(unitPrice: number, quantity: number, vatRate: number) {
  const supplyAmount = unitPrice * quantity;
  const vatAmount = vatRate === 0 ? 0 : Math.round(supplyAmount * vatRate);
  return {
    supplyAmount,
    vatAmount,
    lineTotal: supplyAmount + vatAmount,
  };
}

export function buildOrderLines(
  items: Array<{ menuItem: MenuItem; quantity: number }>,
): { lines: OrderLine[]; totals: OrderTotals } {
  const lines: OrderLine[] = items
    .filter((item) => item.quantity > 0)
    .map(({ menuItem, quantity }) => {
      const amounts = lineAmounts(menuItem.unitPrice, quantity, menuItem.vatRate);
      return {
        menuItemId: menuItem.id,
        name: menuItem.name,
        category: menuItem.category,
        unitPrice: menuItem.unitPrice,
        unit: menuItem.unit,
        vatRate: menuItem.vatRate,
        quantity,
        ...amounts,
      };
    });

  const totals = lines.reduce<OrderTotals>(
    (acc, line) => {
      if (line.unit === "개") acc.cookieCount += line.quantity;
      else acc.cakePans += line.quantity;
      acc.supplyAmount += line.supplyAmount;
      acc.vatAmount += line.vatAmount;
      acc.grandTotal += line.lineTotal;
      return acc;
    },
    {
      cakePans: 0,
      cookieCount: 0,
      supplyAmount: 0,
      vatAmount: 0,
      grandTotal: 0,
    },
  );

  return { lines, totals };
}

export function previewTotals(
  menu: MenuItem[],
  quantities: Record<string, number>,
): OrderTotals {
  const selected = menu
    .map((menuItem) => ({
      menuItem,
      quantity: quantities[menuItem.id] ?? 0,
    }))
    .filter((item) => item.quantity > 0);
  return buildOrderLines(selected).totals;
}
