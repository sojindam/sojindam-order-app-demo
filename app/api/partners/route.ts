import { listPublicPartners } from "@/lib/db";
import { jsonOk } from "@/lib/http";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  return jsonOk({ ok: true, partners: await listPublicPartners() });
}
