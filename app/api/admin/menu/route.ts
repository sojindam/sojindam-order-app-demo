import { createMenuItem, listMenu } from "@/lib/db";
import { assertSameOrigin, jsonError, jsonOk, readJson } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";
import { normalizeMenuImageUrl } from "@/lib/menu-images";
import { firstZodError, menuCreateSchema } from "@/lib/validations";

export async function GET() {
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);
  return jsonOk({ ok: true, items: await listMenu(true) });
}

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const parsed = menuCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(firstZodError(parsed.error));

  const imageUrl = parsed.data.imageUrl === undefined ? undefined : normalizeMenuImageUrl(parsed.data.imageUrl);
  if (imageUrl && !imageUrl.ok) return jsonError(imageUrl.message);

  const item = await createMenuItem({
    ...parsed.data,
    imageUrl: imageUrl ? imageUrl.value : undefined,
  });
  return jsonOk({ ok: true, item });
}
