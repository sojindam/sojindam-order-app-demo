import { updatePartner } from "@/lib/db";
import { assertSameOrigin, jsonError, jsonOk, readJson } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";
import { firstZodError, partnerUpdateSchema } from "@/lib/validations";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const parsed = partnerUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(firstZodError(parsed.error));

  const { id } = await context.params;
  const partner = await updatePartner(id, parsed.data);
  if (!partner) return jsonError("거래처를 찾을 수 없습니다.", 404);
  return jsonOk({ ok: true, partner });
}
