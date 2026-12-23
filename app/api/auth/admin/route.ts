import { NextResponse } from "next/server";
import { verifySecret } from "@/lib/crypto";
import { getAdminPinRecord } from "@/lib/db";
import { assertSameOrigin, jsonError, rateLimitOrReject, readJson } from "@/lib/http";
import { buildSessionCookie } from "@/lib/session";
import { adminLoginSchema, firstZodError } from "@/lib/validations";

export async function POST(request: Request) {
  const limited = await rateLimitOrReject(request, "auth-admin", 8, 10 * 60 * 1000);
  if (limited) return limited;
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);

  const parsed = adminLoginSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(firstZodError(parsed.error));

  const pin = await getAdminPinRecord();
  if (!verifySecret(parsed.data.pin, pin.salt, pin.hash)) {
    return jsonError("관리자 PIN이 올바르지 않습니다.", 401);
  }

  const cookie = await buildSessionCookie("admin");
  const response = NextResponse.json({ ok: true });
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}
