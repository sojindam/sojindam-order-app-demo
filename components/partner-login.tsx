"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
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

const SIGNATURE_CAKES = [
  { src: "/cakes/strawberry-nutella.jpg", alt: "초코생딸기" },
  { src: "/cakes/strawberry-fondue.jpg", alt: "딸기 퐁듀" },
] as const;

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
    <main className="min-h-dvh w-full overflow-x-hidden bg-[var(--color-cream)]">
      <div className="sm:mx-auto sm:max-w-md sm:pt-8">
        <div className="relative h-[300px] w-full overflow-hidden sm:h-[308px] sm:rounded-t-[28px] sm:border sm:border-[var(--color-line)] sm:shadow-[0_10px_30px_-18px_rgba(31,27,24,0.18)]">
          {/* Data URLs and local /cakes photos are stored as-is; next/image is unnecessary here. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/cakes/strawberry-tiramisu.jpg"
            alt="서산 바다를 배경으로 한 딸기 티라미수"
            loading="eager"
            decoding="sync"
            className="h-full w-full object-cover object-[60%_56%]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, rgba(15, 38, 60, 0.28) 0%, rgba(15, 38, 60, 0) 48%, rgba(247, 245, 242, 0) 72%, #F7F5F2 100%)",
            }}
          />
          <div className="absolute inset-x-0 top-0 px-5 pt-[calc(1.15rem+env(safe-area-inset-top))]">
            <p className="text-[11px] font-bold tracking-[0.26em] text-white [text-shadow:0_1px_10px_rgba(15,38,60,0.55)]">
              SOJINDAM
            </p>
            <h1 className="mt-1.5 text-[30px] font-bold leading-tight tracking-[-0.02em] text-white [text-shadow:0_1px_12px_rgba(15,38,60,0.5)]">
              소진담 서산점
            </h1>
            <p className="mt-1.5 text-[13px] font-medium text-white/95 [text-shadow:0_1px_8px_rgba(15,38,60,0.5)]">
              거래처 케이크 발주 · 내일 납품분 바로 접수
            </p>
          </div>
        </div>
      </div>

      <div className="relative z-10 mx-auto -mt-8 w-full max-w-md px-5 pb-2 safe-bottom">
        <div className="float-shadow rounded-[24px] border border-[var(--color-line)] bg-white px-5 py-6">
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
          className="mt-5 rounded-[18px] border border-[var(--color-line)] bg-[var(--color-surface-2)] p-5"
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
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[11px] font-semibold text-[var(--color-amber-dark)] tabular"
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

        <div className="mt-4 flex items-center gap-3 rounded-[18px] border border-[var(--color-line)] bg-white px-3.5 py-3">
          <div className="flex shrink-0 gap-1.5">
            {SIGNATURE_CAKES.map((cake) => (
              <span
                key={cake.src}
                className="relative inline-flex h-[52px] w-[52px] overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface-2)]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={cake.src} alt={cake.alt} className="h-full w-full object-cover" />
              </span>
            ))}
          </div>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-[var(--color-espresso)]">소진담 시그니처 실물 케이크</p>
            <p className="mt-0.5 text-[12px] leading-snug text-[var(--color-cocoa)]">
              초코생딸기 · 딸기 퐁듀 · 딸기 티라미수
            </p>
          </div>
        </div>

        <Link
          href="/admin/login"
          className="mt-4 inline-flex min-h-11 w-full items-center justify-center text-sm font-semibold text-[var(--color-amber-dark)]"
        >
          사장님 관리 화면
        </Link>
      </div>
    </main>
  );
}
