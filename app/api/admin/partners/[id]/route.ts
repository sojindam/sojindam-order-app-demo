import { deletePartner, findActivePartnerConflict, getPartner, updatePartner } from "@/lib/db";
import { assertSameOrigin, jsonError, jsonOk, readJson } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";
import { firstZodError, partnerUpdateSchema } from "@/lib/validations";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const parsed = partnerUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(firstZodError(parsed.error));

  const { id } = await context.params;
  const current = await getPartner(id);
  if (!current) return jsonError("거래처를 찾을 수 없습니다.", 404);

  const nextName = parsed.data.name ?? current.name;
  const nextCode = parsed.data.code ?? current.code ?? "";
  const staysActive = parsed.data.active ?? current.active;
  if (staysActive && nextCode) {
    const conflict = await findActivePartnerConflict(nextName, nextCode, id);
    if (conflict === "name") return jsonError("이미 등록된 거래처 이름입니다.", 409);
    if (conflict === "code") return jsonError("이미 사용 중인 코드입니다.", 409);
  }

  const partner = await updatePartner(id, parsed.data);
  if (!partner) return jsonError("거래처를 찾을 수 없습니다.", 404);
  return jsonOk({ ok: true, partner });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const { id } = await context.params;
  const result = await deletePartner(id);
  if (result.status === "missing") return jsonError("거래처를 찾을 수 없습니다.", 404);
  if (result.status === "deactivated") {
    return jsonOk({
      ok: true,
      deleted: false,
      deactivated: true,
      partner: result.partner,
      message: "주문 내역이 있는 거래처는 삭제할 수 없어 비활성(숨김) 처리했습니다.",
    });
  }
  return jsonOk({ ok: true, deleted: true, message: "거래처를 삭제했습니다." });
}
