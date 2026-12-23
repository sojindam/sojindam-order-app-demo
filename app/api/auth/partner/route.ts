import { NextResponse } from "next/server";
import { verifySecret } from "@/lib/crypto";
import { findPartnerByCode, getPartnerAuth } from "@/lib/db";
import { assertSameOrigin, jsonError, rateLimitOrReject, readJson } from "@/lib/http";
import { buildSessionCookie } from "@/lib/session";
import { firstZodError, partnerLoginSchema } from "@/lib/validations";

export async function POST(request: Request) {
  const limited = await rateLimitOrReject(request, "auth-partner", 12, 10 * 60 * 1000);
  if (limited) return limited;
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);

  const parsed = partnerLoginSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(firstZodError(parsed.error));

  const { partnerId, code } = parsed.data;
  let partner:
    | { id: string; name: string; code_salt: string; code_hash: string; active: number }
    | null
    | undefined;

  if (partnerId) {
    partner = await getPartnerAuth(partnerId);
    if (!partner || partner.active !== 1 || !verifySecret(code, partner.code_salt, partner.code_hash)) {
      return jsonError("거래처 또는 발주 코드가 올바르지 않습니다.", 401);
    }
  } else {
    partner = await findPartnerByCode(code, (salt, hash) => verifySecret(code, salt, hash));
    if (!partner) return jsonError("발주 코드가 올바르지 않습니다.", 401);
  }

  const cookie = await buildSessionCookie("partner", partner.id);
  const response = NextResponse.json({
    ok: true,
    partner: { id: partner.id, name: partner.name },
  });
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}
