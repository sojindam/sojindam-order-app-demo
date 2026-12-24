import { getDepositSettings, getOrderCutoff, listMenu } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/http";
import { requireAdminSession, requirePartnerSession } from "@/lib/session";

export async function GET() {
  const partner = await requirePartnerSession();
  const admin = await requireAdminSession();
  if (!partner && !admin) return jsonError("로그인이 필요합니다.", 401);
  return jsonOk({
    ok: true,
    items: await listMenu(Boolean(admin)),
    cutoff: await getOrderCutoff(),
    deposit: await getDepositSettings(),
  });
}
