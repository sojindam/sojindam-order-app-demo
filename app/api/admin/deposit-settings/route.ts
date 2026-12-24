import { getDepositSettings, saveDepositSettings } from "@/lib/db";
import { assertSameOrigin, jsonError, jsonOk, readJson } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";
import { depositSettingsSchema, firstZodError } from "@/lib/validations";

export async function GET() {
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);
  return jsonOk({ ok: true, settings: await getDepositSettings() });
}

export async function PATCH(request: Request) {
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const parsed = depositSettingsSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(firstZodError(parsed.error));

  const settings = await saveDepositSettings(parsed.data);
  return jsonOk({ ok: true, settings });
}
