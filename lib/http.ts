import "server-only";
import { NextResponse } from "next/server";
import { checkRateLimit, clientIp } from "@/lib/ratelimit";

function noStoreHeaders(init?: HeadersInit) {
  const headers = new Headers(init);
  headers.set("Cache-Control", "no-store");
  return headers;
}

export function jsonOk<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, { ...init, headers: noStoreHeaders(init?.headers) });
}

export function jsonError(message: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json(
    { ok: false, message, ...extra },
    { status, headers: noStoreHeaders() },
  );
}

export async function rateLimitOrReject(
  request: Request,
  scope: string,
  limit: number,
  windowMs: number,
) {
  const result = await checkRateLimit(`${scope}:${clientIp(request.headers)}`, limit, windowMs);
  if (result.ok) return null;
  return NextResponse.json(
    { ok: false, message: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." },
    {
      status: 429,
      headers: { "Retry-After": String(result.retryAfterSec) },
    },
  );
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("host");
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function readJson(request: Request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
