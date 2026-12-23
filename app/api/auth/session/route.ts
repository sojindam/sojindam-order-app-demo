import { jsonOk } from "@/lib/http";
import { readSession, requirePartnerSession } from "@/lib/session";

export async function GET() {
  const session = await readSession();
  if (!session) return jsonOk({ ok: true, session: null });
  if (session.role === "admin") {
    return jsonOk({ ok: true, session: { role: "admin" } });
  }
  const partner = await requirePartnerSession();
  if (!partner) return jsonOk({ ok: true, session: null });
  return jsonOk({
    ok: true,
    session: { role: "partner", partner: { id: partner.partner.id, name: partner.partner.name } },
  });
}
