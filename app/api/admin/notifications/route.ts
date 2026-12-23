import {
  countUnreadNotifications,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/db";
import { assertSameOrigin, jsonError, jsonOk, readJson } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";
import { firstZodError, notificationReadSchema } from "@/lib/validations";

export async function GET() {
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);
  return jsonOk({
    ok: true,
    unread: await countUnreadNotifications(),
    notifications: await listNotifications(30),
  });
}

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return jsonError("허용되지 않은 요청입니다.", 403);
  const admin = await requireAdminSession();
  if (!admin) return jsonError("관리자 로그인이 필요합니다.", 401);

  const parsed = notificationReadSchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success) return jsonError(firstZodError(parsed.error));

  if (parsed.data.id) {
    const notification = await markNotificationRead(parsed.data.id);
    if (!notification) return jsonError("알림을 찾을 수 없습니다.", 404);
  } else {
    await markAllNotificationsRead();
  }

  return jsonOk({
    ok: true,
    unread: await countUnreadNotifications(),
    notifications: await listNotifications(30),
  });
}
