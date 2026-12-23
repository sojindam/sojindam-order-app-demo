"use client";

export default function ErrorPage({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-4 text-center">
      <h1 className="text-xl font-semibold">문제가 발생했어요</h1>
      <p className="mt-2 text-sm text-[var(--color-cocoa)]">잠시 후 다시 시도해 주세요.</p>
      <button
        type="button"
        onClick={() => retry()}
        className="pressable mt-6 min-h-12 rounded-2xl bg-[var(--color-amber)] px-5 text-sm font-semibold text-white"
      >
        다시 시도
      </button>
    </main>
  );
}
