import { requireAdminSession } from "@/lib/session";
import { subscribeAdminEvents } from "@/lib/events";
import { jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const encoder = new TextEncoder();
  let unsubscribe = () => {};
  let heartbeat: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream({
    start(controller) {
      const send = (chunk: string) => {
        controller.enqueue(encoder.encode(chunk));
      };
      send(`event: ready\ndata: ${JSON.stringify({ ok: true })}\n\n`);
      unsubscribe = subscribeAdminEvents((notification) => {
        send(`event: ${notification.event}\ndata: ${JSON.stringify(notification)}\n\n`);
      });
      heartbeat = setInterval(() => {
        try {
          send(`: ping\n\n`);
        } catch {
          if (heartbeat) clearInterval(heartbeat);
        }
      }, 15000);

      const close = () => {
        unsubscribe();
        if (heartbeat) clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      request.signal.addEventListener("abort", close);
    },
    cancel() {
      unsubscribe();
      if (heartbeat) clearInterval(heartbeat);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
