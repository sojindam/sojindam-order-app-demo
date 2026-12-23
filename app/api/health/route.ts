import { getDb } from "@/lib/db";
import { jsonOk } from "@/lib/http";

export async function GET() {
  getDb();
  return jsonOk({ ok: true, service: "sojindam-seosan-order" });
}
