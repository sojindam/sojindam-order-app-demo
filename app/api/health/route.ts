import { currentDbKind, ensureDb } from "@/lib/db";
import { jsonOk } from "@/lib/http";

export async function GET() {
  await ensureDb();
  return jsonOk({ ok: true, service: "sojindam-seosan-order", db: currentDbKind() });
}
