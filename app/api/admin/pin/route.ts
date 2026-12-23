import { verifySecret } from "@/lib/crypto";
import { getAdminPinRecord, updateAdminPin } from "@/lib/db";
import { assertSameOrigin, jsonError, jsonOk, rateLimitOrReject, readJson } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";
import { firstZodError, pinChangeSchema } from "@/lib/validations";

export async function POST(request: Request) {
  const limited = await rateLimitOrReject(request, "admin-pin", 8, 10 * 60 * 1000);
  if (limited) return limited;
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const parsed = pinChangeSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(firstZodError(parsed.error));

  const current = await getAdminPinRecord();
  if (!verifySecret(parsed.data.currentPin, current.salt, current.hash)) {
    return jsonError("현재 PIN이 올바르지 않습니다.", 401);
  }

  await updateAdminPin(parsed.data.newPin);
  return jsonOk({ ok: true, message: "관리자 PIN을 변경했습니다." });
}
