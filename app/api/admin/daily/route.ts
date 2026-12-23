import { getDailySummary } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";
import { firstZodError, isoDateSchema } from "@/lib/validations";
import { tomorrowSeoul } from "@/lib/format";

export async function GET(request: Request) {
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const url = new URL(request.url);
  const date = url.searchParams.get("date") || tomorrowSeoul();
  const parsed = isoDateSchema.safeParse(date);
  if (!parsed.success) return jsonError(firstZodError(parsed.error));

  return jsonOk({ ok: true, summary: await getDailySummary(parsed.data) });
}
