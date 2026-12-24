export function CakeThumb({
  name,
  imageUrl,
  size = "md",
}: {
  category?: string;
  name: string;
  imageUrl?: string | null;
  size?: "sm" | "md";
}) {
  const box = size === "sm" ? "h-11 w-11 rounded-xl" : "h-14 w-14 rounded-2xl";

  if (imageUrl) {
    return (
      <span
        className={`relative inline-flex shrink-0 overflow-hidden border border-[var(--color-line)] bg-[var(--color-surface-2)] ${box}`}
      >
        {/* Data URLs and local /cakes photos are stored as-is; next/image is unnecessary here. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imageUrl} alt="" className="aspect-square h-full w-full object-cover" />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center border border-[var(--color-line)] bg-[var(--color-surface-2)] text-[var(--color-line-strong)] ${box}`}
      aria-hidden="true"
      title={name}
    >
      <svg viewBox="0 0 56 56" className={size === "sm" ? "h-7 w-7" : "h-8 w-8"} fill="none">
        <ellipse cx="28" cy="42" rx="14" ry="3" stroke="currentColor" strokeWidth="1.6" />
        <rect x="16" y="24" width="24" height="16" rx="3" stroke="currentColor" strokeWidth="1.6" />
        <path d="M16 25c4-6 20-6 24 0" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="28" cy="18" r="3.2" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    </span>
  );
}
