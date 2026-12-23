import { listPublicPartners } from "@/lib/db";
import { jsonOk } from "@/lib/http";

export async function GET() {
  return jsonOk({ ok: true, partners: await listPublicPartners() });
}
