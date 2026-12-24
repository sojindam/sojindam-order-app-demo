import { getDepositSettings } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/http";
import { requireAdminSession, requirePartnerSession } from "@/lib/session";

export async function GET() {
  const partner = await requirePartnerSession();
  const admin = await requireAdminSession();
  if (!partner && !admin) return jsonError("로그인이 필요합니다.", 401);

  const settings = await getDepositSettings();
  return jsonOk({
    ok: true,
    bank_name: settings.bankName,
    account_number: settings.accountNumber,
    account_holder: settings.accountHolder,
    guide_note: settings.guideNote,
    deposit: settings,
  });
}
