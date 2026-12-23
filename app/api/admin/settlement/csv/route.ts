import { getMonthlySettlement, listSettlementDetails } from "@/lib/db";
import { currentMonthSeoul } from "@/lib/format";
import { jsonError } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";
import { firstZodError, monthSchema } from "@/lib/validations";

function csvEscape(value: string | number) {
  const text = String(value);
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export async function GET(request: Request) {
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const url = new URL(request.url);
  const month = url.searchParams.get("month") || currentMonthSeoul();
  const parsed = monthSchema.safeParse(month);
  if (!parsed.success) return jsonError(firstZodError(parsed.error));

  const settlement = await getMonthlySettlement(parsed.data);
  const details = await listSettlementDetails(parsed.data);

  const lines = [
    ["거래처", "발주건수", "케이크판수", "쿠키개수", "공급가액", "부가세", "합계", "품목 내역"].join(","),
    ...settlement.rows.map((row) =>
      [
        csvEscape(row.partnerName),
        row.orderCount,
        row.cakePans,
        row.cookieCount,
        row.supplyAmount,
        row.vatAmount,
        row.grandTotal,
        csvEscape(row.items.map((item) => `${item.name} ${item.quantity}${item.unit}`).join(" / ")),
      ].join(","),
    ),
    [
      "합계",
      settlement.totals.orderCount,
      settlement.totals.cakePans,
      settlement.totals.cookieCount,
      settlement.totals.supplyAmount,
      settlement.totals.vatAmount,
      settlement.totals.grandTotal,
      csvEscape(settlement.itemTotals.map((item) => `${item.name} ${item.quantity}${item.unit}`).join(" / ")),
    ].join(","),
    "",
    ["납품일", "거래처", "품목", "수량", "단위", "단가", "공급가액", "부가세", "합계", "상태"].join(","),
    ...details.map((row) =>
      [
        csvEscape(String(row.delivery_date)),
        csvEscape(String(row.partner_name)),
        csvEscape(String(row.item_name)),
        row.quantity,
        csvEscape(String(row.unit)),
        row.unit_price,
        row.supply_amount,
        row.vat_amount,
        row.line_total,
        csvEscape(String(row.status)),
      ].join(","),
    ),
  ];

  const body = `\uFEFF${lines.join("\n")}`;
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sojindam-${parsed.data}-settlement.csv"`,
    },
  });
}
