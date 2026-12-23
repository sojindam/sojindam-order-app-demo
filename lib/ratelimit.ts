import "server-only";
import { consumeRateLimit } from "@/lib/db";

export function clientIp(headers: Headers): string {
  return (
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip") ||
    "unknown"
  );
}

export async function checkRateLimit(key: string, limit: number, windowMs: number) {
  return consumeRateLimit(key, limit, windowMs);
}
