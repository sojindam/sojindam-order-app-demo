"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { CakeThumb } from "@/components/cake-thumb";
import { api } from "@/lib/client";
import type { PublicPartner } from "@/lib/types";

const USAGE_STEPS = [
  {
    title: "발주 로그인",
    body: "거래처를 선택하고 안내받은 4자리 코드를 입력하세요. 전용 링크로 열면 바로 들어갑니다.",
  },
  {
    title: "발주 마감 · 오후 3시",
    body: "기본 마감은 오후 3시까지이며, 내일 납품분 기준으로 접수됩니다.",
  },
  {
    title: "수정 · 취소",
    body: "접수됨 상태에서는 주문내역에서 수정할 수 있고, 접수됨·확인완료 상태에서는 발주를 취소할 수 있습니다.",
  },
  {
    title: "홈 화면 추가",
    body: "Safari·Chrome 메뉴에서 ‘홈 화면에 추가’를 누르면 앱처럼 바로 열립니다.",
  },
];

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
            <CakeThumb name="딸기 티라미수" imageUrl="/cakes/strawberry-tiramisu.jpg" />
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

      <section
        aria-labelledby="usage-guide-title"
        className="mt-5 rounded-[18px] border border-[var(--color-line)] bg-[var(--color-surface)] p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="usage-guide-title" className="text-sm font-bold text-[var(--color-espresso)]">
            이용 안내
          </h2>
          <span className="text-[11px] font-medium tracking-[0.12em] text-[var(--color-muted)]">GUIDE</span>
        </div>
        <ol className="mt-4 space-y-3">
          {USAGE_STEPS.map((step, index) => (
            <li key={step.title} className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-2)] text-[11px] font-semibold text-[var(--color-amber-dark)] tabular"
              >
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[var(--color-espresso)]">{step.title}</p>
                <p className="mt-0.5 text-[13px] leading-snug text-[var(--color-cocoa)]">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-4 border-t border-[var(--color-line)] pt-3 text-xs text-[var(--color-muted)]">
          품절된 품목은 자동 차단됩니다. 코드 분실·문의는 소진담 서산점으로 연락해 주세요.
        </p>
      </section>

      <Link
        href="/admin/login"
        className="mt-6 inline-flex min-h-11 items-center justify-center text-sm font-semibold text-[var(--color-amber-dark)]"
      >
        사장님 관리 화면
      </Link>
    </main>
  );
}
