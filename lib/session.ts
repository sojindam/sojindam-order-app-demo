import "server-only";
import { cookies } from "next/headers";
import { createDbSession, deleteDbSession, getPartner, readDbSession } from "@/lib/db";
import type { SessionPayload, SessionRole } from "@/lib/types";

export const SESSION_COOKIE = "sojindam_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14;

export function cookieSecure() {
  if (process.env.SOJINDAM_INSECURE_COOKIES === "1") return false;
  return process.env.NODE_ENV === "production";
}

export async function buildSessionCookie(role: SessionRole, partnerId?: string) {
  const created = await createDbSession(role, partnerId);
  return {
    name: SESSION_COOKIE,
    value: created.token,
    options: {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: cookieSecure(),
      path: "/",
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
    },
  };
}

export async function clearSessionCookie() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await deleteDbSession(token);
}

export async function readSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return readDbSession(token);
}

export async function requirePartnerSession() {
  const session = await readSession();
  if (!session || session.role !== "partner" || !session.partnerId) return null;
  const partner = await getPartner(session.partnerId);
  if (!partner || !partner.active) return null;
  return { session, partner };
}

export async function requireAdminSession() {
  const session = await readSession();
  if (!session || session.role !== "admin") return null;
  return session;
}
