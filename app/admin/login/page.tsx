"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { api } from "@/lib/client";

export default function AdminLoginPage() {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      await api("/api/auth/admin", { method: "POST", body: JSON.stringify({ pin }) });
      router.replace("/admin");
    } catch (err) {
      setError(err instanceof Error ? err.message : "로그인에 실패했습니다.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-8 safe-bottom">
      <div className="card-surface px-5 py-7 text-center">
      <p className="text-[11px] font-semibold tracking-[0.22em] text-[var(--color-caramel)]">SOJINDAM</p>
      <h1 className="mt-2 text-3xl font-bold">소진담 서산점</h1>
      <p className="mt-2 text-sm text-[var(--color-cocoa)]">
        사장님 관리 · 실시간 주문, 오늘 생산표, 월별 정산
      </p>
      <form onSubmit={onSubmit} className="mt-6 text-left">
        <label className="block text-sm font-semibold" htmlFor="pin">
          관리자 PIN
        </label>
        <input
          id="pin"
          inputMode="numeric"
          value={pin}
          onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 8))}
          aria-describedby={error ? "pin-error" : undefined}
          className="mt-2 min-h-14 w-full rounded-2xl border border-[var(--color-line-strong)] bg-white px-4 text-center text-2xl tracking-[0.3em] tabular"
        />
        {error ? (
          <p id="pin-error" className="mt-3 text-sm text-[var(--color-strawberry)]">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={loading || pin.length < 4}
          className="pressable mt-5 min-h-12 w-full rounded-2xl bg-[var(--color-amber)] font-semibold text-white disabled:bg-[var(--color-surface-2)] disabled:text-[var(--color-muted)]"
        >
          {loading ? "확인 중..." : "관리 화면 열기"}
        </button>
      </form>
      </div>
      <p className="mt-4 text-sm text-[var(--color-cocoa)]">
        데모 PIN은 <strong>0000</strong>이며, 설정에서 바로 바꿀 수 있습니다.
      </p>
      <Link href="/" className="mt-6 inline-flex min-h-11 items-center justify-center text-sm font-semibold text-[var(--color-amber-dark)]">
        거래처 발주로 돌아가기
      </Link>
    </main>
  );
}
