"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { CakeThumb } from "@/components/cake-thumb";
import { api } from "@/lib/client";
import type { PublicPartner } from "@/lib/types";

export function PartnerLogin() {
  const router = useRouter();
  const [partners, setPartners] = useState<PublicPartner[]>([]);
  const [partnerId, setPartnerId] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    api<{ partners: PublicPartner[] }>("/api/partners")
      .then((data) => {
        setPartners(data.partners);
        if (data.partners[0]) setPartnerId(data.partners[0].id);
      })
      .catch(() => setError("거래처 목록을 불러오지 못했습니다."))
      .finally(() => setBooting(false));

    api<{ session: { role: string } | null }>("/api/auth/session")
      .then((data) => {
        if (data.session?.role === "partner") router.replace("/order");
        if (data.session?.role === "admin") router.replace("/admin");
      })
      .catch(() => undefined);
  }, [router]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await api("/api/auth/partner", {
        method: "POST",
        body: JSON.stringify({ partnerId, code }),
      });
      router.replace("/order");
    } catch (err) {
      setError(err instanceof Error ? err.message : "로그인에 실패했습니다.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10 safe-bottom">
      <div className="card-surface px-5 py-7">
      <div className="mb-6 text-center">
        <div className="mb-4 flex justify-center">
          <CakeThumb category="딸기" name="딸기 생크림" />
        </div>
        <p className="text-[11px] font-semibold tracking-[0.22em] text-[var(--color-caramel)]">SOJINDAM</p>
        <h1 className="mt-2 text-[28px] font-bold leading-tight">소진담 서산점</h1>
        <p className="mt-2 text-sm text-[var(--color-cocoa)]">
          거래처 케이크 발주 · 내일 납품분을 휴대폰에서 바로 넣습니다.
        </p>
      </div>

      <form onSubmit={onSubmit} className="text-left">
        <label className="block text-sm font-semibold" htmlFor="partner">
          거래처
        </label>
        {booting ? (
          <div className="skeleton mt-2 h-12 rounded-2xl" />
        ) : (
          <select
            id="partner"
            value={partnerId}
            onChange={(event) => setPartnerId(event.target.value)}
            className="mt-2 min-h-12 w-full rounded-2xl border border-[var(--color-line-strong)] bg-white px-4 text-base"
          >
            {partners.map((partner) => (
              <option key={partner.id} value={partner.id}>
                {partner.name}
              </option>
            ))}
          </select>
        )}

        <label className="mt-4 block text-sm font-semibold" htmlFor="code">
          발주 코드 4자리
        </label>
        <input
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={4}
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 4))}
          aria-describedby={error ? "login-error" : undefined}
          className="mt-2 min-h-14 w-full rounded-2xl border border-[var(--color-line-strong)] bg-white px-4 text-center text-2xl tracking-[0.4em] tabular"
          placeholder="••••"
        />

        {error ? (
          <p id="login-error" className="mt-3 text-sm text-[var(--color-strawberry)]">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={loading || code.length !== 4 || !partnerId}
          className="pressable mt-5 min-h-12 w-full rounded-2xl bg-[var(--color-amber)] text-base font-semibold text-white disabled:bg-[var(--color-surface-2)] disabled:text-[var(--color-muted)]"
        >
          {loading ? "확인 중..." : "발주 시작"}
        </button>
      </form>
      </div>

      <div className="mt-5 rounded-[18px] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-sm text-[var(--color-cocoa)]">
        <p className="font-semibold text-[var(--color-espresso)]">데모 계정</p>
        <p className="mt-1">샘플 카페 A · 1001</p>
        <p>샘플 카페 B · 1002</p>
        <p>서산 테스트 카페 · 1003</p>
        <p className="mt-2">바로가기 예시: /order?code=1001</p>
      </div>

      <Link href="/admin/login" className="mt-6 inline-flex min-h-11 items-center justify-center text-sm font-semibold text-[var(--color-amber-dark)]">
        사장님 관리 화면
      </Link>
    </main>
  );
}
