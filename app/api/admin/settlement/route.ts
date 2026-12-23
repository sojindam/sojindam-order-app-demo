import { getMonthlySettlement } from "@/lib/db";
import { currentMonthSeoul } from "@/lib/format";
import { jsonError, jsonOk } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";
import { firstZodError, monthSchema } from "@/lib/validations";

export async function GET(request: Request) {
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const url = new URL(request.url);
  const month = url.searchParams.get("month") || currentMonthSeoul();
  const parsed = monthSchema.safeParse(month);
  if (!parsed.success) return jsonError(firstZodError(parsed.error));

  return jsonOk({ ok: true, settlement: await getMonthlySettlement(parsed.data) });
}
