"use client";

import { useEffect, useState } from "react";

const STORAGE_KEY = "sojindam_install_guide_dismissed";

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

function detectPlatform(): "ios" | "android" | "other" {
  const ua = window.navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "other";
}

export function InstallGuide() {
  const [open, setOpen] = useState(false);
  const [platform, setPlatform] = useState<"ios" | "android" | "other">("other");

  useEffect(() => {
    if (isStandalone()) return;
    if (window.localStorage.getItem(STORAGE_KEY) === "1") return;
    const next = detectPlatform();
    if (next === "other") return;
    const timer = window.setTimeout(() => {
      setPlatform(next);
      setOpen(true);
    }, 900);
    return () => window.clearTimeout(timer);
  }, []);

  function dismiss() {
    window.localStorage.setItem(STORAGE_KEY, "1");
    setOpen(false);
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] bg-[rgba(42,29,20,0.36)] px-4" onClick={dismiss}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-guide-title"
        className="sheet-enter absolute inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] mx-auto max-w-md rounded-[24px] border border-[var(--color-line)] bg-[var(--color-paper)] p-5"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="text-xs font-semibold text-[var(--color-amber-dark)]">홈 화면에 앱으로 추가</p>
        <h2 id="install-guide-title" className="mt-1 text-xl font-bold">
          소진담 발주를 앱처럼 쓰세요
        </h2>
        {platform === "ios" ? (
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-[var(--color-cocoa)]">
            <li>Safari 하단의 공유 버튼을 누릅니다.</li>
            <li>홈 화면에 추가를 선택합니다.</li>
            <li>추가를 누르면 다음부터 바로 발주할 수 있습니다.</li>
          </ol>
        ) : (
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-[var(--color-cocoa)]">
            <li>Chrome 오른쪽 위 메뉴를 엽니다.</li>
            <li>홈 화면에 추가 또는 앱 설치를 선택합니다.</li>
            <li>설치를 누르면 주소창 없이 발주 화면이 열립니다.</li>
          </ol>
        )}
        <button
          type="button"
          onClick={dismiss}
          className="pressable mt-5 min-h-12 w-full rounded-2xl bg-[var(--color-espresso)] font-semibold text-white"
        >
          확인했습니다
        </button>
      </section>
    </div>
  );
}
