import { createPartner, findActivePartnerConflict, listPartners } from "@/lib/db";
import { assertSameOrigin, jsonError, jsonOk, readJson } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";
import { firstZodError, partnerCreateSchema } from "@/lib/validations";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);
  return jsonOk({ ok: true, partners: await listPartners() });
}

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const parsed = partnerCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(firstZodError(parsed.error));

  const conflict = await findActivePartnerConflict(parsed.data.name, parsed.data.code);
  if (conflict === "name") return jsonError("이미 등록된 거래처 이름입니다.", 409);
  if (conflict === "code") return jsonError("이미 사용 중인 코드입니다.", 409);

  const partner = await createPartner(parsed.data.name, parsed.data.code);
  return jsonOk({ ok: true, partner });
}
