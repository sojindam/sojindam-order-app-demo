export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(
    { ok: true, service: "sojindam-seosan-order" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
