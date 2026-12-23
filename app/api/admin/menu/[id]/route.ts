import { updateMenuItem } from "@/lib/db";
import { assertSameOrigin, jsonError, jsonOk, readJson } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";
import { firstZodError, menuUpdateSchema } from "@/lib/validations";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const parsed = menuUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(firstZodError(parsed.error));

  const { id } = await context.params;
  const item = await updateMenuItem(id, parsed.data);
  if (!item) return jsonError("메뉴를 찾을 수 없습니다.", 404);
  return jsonOk({ ok: true, item });
}
