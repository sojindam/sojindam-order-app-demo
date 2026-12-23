export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: "include",
    cache: "no-store",
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });

  const data = (await response.json().catch(() => ({}))) as T & { message?: string };
  if (!response.ok) {
    if (
      response.status === 401 &&
      (data.message || "").includes("로그인") &&
      typeof window !== "undefined" &&
      window.location.pathname.startsWith("/admin") &&
      window.location.pathname !== "/admin/login"
    ) {
      window.location.replace("/admin/login");
      throw new Error("관리자 로그인이 필요합니다.");
    }
    throw new Error(data.message || "요청에 실패했습니다.");
  }
  return data;
}
