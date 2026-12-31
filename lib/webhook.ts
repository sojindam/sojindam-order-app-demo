import "server-only";
import { createHmac } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import {
  getNotificationSettings,
  getWebhookSecret,
  insertWebhookDelivery,
} from "@/lib/db";
import type { OrderNotifyEvent, OrderNotifyPayload, WebhookDeliveryLog } from "@/lib/types";

const BLOCKED_HOSTS = new Set(["localhost", "localhost.localdomain", "metadata.google.internal"]);

function allowLocalWebhook() {
  return process.env.SOJINDAM_ALLOW_LOCAL_WEBHOOK === "1";
}

function ipv4ToInt(ip: string) {
  return ip.split(".").reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

function isPrivateIpv4(ip: string) {
  const value = ipv4ToInt(ip);
  const ranges: Array<[number, number]> = [
    [ipv4ToInt("0.0.0.0"), ipv4ToInt("0.255.255.255")],
    [ipv4ToInt("10.0.0.0"), ipv4ToInt("10.255.255.255")],
    [ipv4ToInt("100.64.0.0"), ipv4ToInt("100.127.255.255")],
    [ipv4ToInt("127.0.0.0"), ipv4ToInt("127.255.255.255")],
    [ipv4ToInt("169.254.0.0"), ipv4ToInt("169.254.255.255")],
    [ipv4ToInt("172.16.0.0"), ipv4ToInt("172.31.255.255")],
    [ipv4ToInt("192.168.0.0"), ipv4ToInt("192.168.255.255")],
    [ipv4ToInt("198.18.0.0"), ipv4ToInt("198.19.255.255")],
  ];
  return ranges.some(([start, end]) => value >= start && value <= end);
}

function isPrivateIpv6(ip: string) {
  const normalized = ip.toLowerCase();
  return (
    normalized === "::1" ||
    normalized === "::" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe80:") ||
    normalized.startsWith("::ffff:127.") ||
    normalized.startsWith("::ffff:10.") ||
    normalized.startsWith("::ffff:192.168.") ||
    normalized.startsWith("::ffff:169.254.")
  );
}

function isPrivateAddress(address: string) {
  const version = isIP(address);
  if (version === 4) return isPrivateIpv4(address);
  if (version === 6) return isPrivateIpv6(address);
  return true;
}

function isLoopbackHost(host: string) {
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

export async function assertSafeWebhookUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("웹훅 URL 형식이 올바르지 않습니다.");
  }

  if (url.username || url.password) {
    throw new Error("웹훅 URL에 계정 정보를 넣을 수 없습니다.");
  }

  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const localAllowed = allowLocalWebhook() && isLoopbackHost(host);

  if (url.protocol !== "https:" && !(localAllowed && url.protocol === "http:")) {
    throw new Error("웹훅 URL은 https:// 만 사용할 수 있습니다.");
  }

  if (!localAllowed) {
    if (BLOCKED_HOSTS.has(host) || host.endsWith(".localhost") || host.endsWith(".local")) {
      throw new Error("내부망 주소로는 웹훅을 보낼 수 없습니다.");
    }
    if (isIP(host) && isPrivateAddress(host)) {
      throw new Error("내부망 주소로는 웹훅을 보낼 수 없습니다.");
    }
    const resolved = await lookup(host, { all: true });
    if (resolved.some((entry) => isPrivateAddress(entry.address))) {
      throw new Error("내부망 주소로는 웹훅을 보낼 수 없습니다.");
    }
  }

  return url;
}

export function signWebhookBody(body: string, secret: string) {
  return `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
}

function eventEnabled(
  event: OrderNotifyEvent | "test",
  settings: Awaited<ReturnType<typeof getNotificationSettings>>,
) {
  if (event === "test") return true;
  if (event === "order_created") return settings.onCreated;
  if (event === "order_canceled") return settings.onCanceled;
  if (event === "order_updated" || event === "order_confirmed" || event === "order_status_changed") {
    return settings.onUpdated;
  }
  return settings.onCanceled;
}

export async function deliverWebhook(
  payload: OrderNotifyPayload,
  options?: { force?: boolean },
): Promise<WebhookDeliveryLog | null> {
  const settings = await getNotificationSettings();
  if (!settings.webhookUrl) return null;
  if (!options?.force && payload.event !== "test" && !eventEnabled(payload.event, settings)) {
    return null;
  }

  const body = JSON.stringify(payload);
  let status: number | null = null;
  let success = false;
  let error = "";

  try {
    const url = await assertSafeWebhookUrl(settings.webhookUrl);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": "Sojindam-Seosan-Order/1.0",
    };
    const secret = await getWebhookSecret();
    if (secret) {
      const signature = signWebhookBody(body, secret);
      headers["X-Sojindam-Signature"] = signature;
      headers["X-Hub-Signature-256"] = signature;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers,
        body,
        signal: controller.signal,
        redirect: "manual",
      });
      status = response.status;
      success = response.status >= 200 && response.status < 300;
      if (!success) error = `HTTP ${response.status}`;
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    error = err instanceof Error ? err.message : "웹훅 전송에 실패했습니다.";
  }

  return await insertWebhookDelivery({
    event: payload.event,
    url: settings.webhookUrl,
    httpStatus: status,
    success,
    error,
  });
}
