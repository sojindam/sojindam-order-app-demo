import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-4 text-center">
      <p className="text-sm font-medium text-[var(--color-muted)]">404</p>
      <h1 className="mt-2 text-xl font-semibold">페이지를 찾을 수 없어요</h1>
      <p className="mt-2 text-sm text-[var(--color-cocoa)]">주소가 바뀌었거나 삭제된 페이지일 수 있어요.</p>
      <Link
        href="/"
        className="mt-6 inline-flex min-h-12 items-center rounded-2xl border border-[var(--color-line)] bg-white px-5 text-sm font-medium"
      >
        처음으로
      </Link>
    </main>
  );
}
