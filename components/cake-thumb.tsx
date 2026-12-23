const PALETTE: Record<string, { plate: string; body: string; band: string; cream: string; accent: string }> = {
  "시그니처 딸기": { plate: "#e8c9a4", body: "#fff6ee", band: "#e15b63", cream: "#ffe8e4", accent: "#c43a40" },
  "프리미엄 홀케이크": { plate: "#d7b48a", body: "#fff8ef", band: "#6b3d2e", cream: "#f3e0c8", accent: "#c9843d" },
  "스탠다드 홀케이크": { plate: "#e2c7a6", body: "#fffaf4", band: "#d9b07a", cream: "#fff1dc", accent: "#b86a2e" },
  "1호 케이크": { plate: "#e8d0b4", body: "#fffaf4", band: "#c9a27a", cream: "#f8ead8", accent: "#8f4f1d" },
  쿠키: { plate: "#e6cba8", body: "#e8b56a", band: "#c9843d", cream: "#f3d7a4", accent: "#8f4f1d" },
};

export function CakeThumb({ category, name }: { category: string; name: string }) {
  const colors = PALETTE[category] ?? PALETTE["스탠다드 홀케이크"];
  const cookie = category === "쿠키" || name === "쿠키";

  return (
    <span
      className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]"
      aria-hidden="true"
    >
      {cookie ? (
        <svg viewBox="0 0 56 56" className="h-11 w-11">
          <circle cx="28" cy="29" r="16" fill={colors.body} />
          <circle cx="28" cy="29" r="16" fill="none" stroke={colors.band} strokeWidth="1.5" />
          <circle cx="22" cy="25" r="2.1" fill={colors.accent} />
          <circle cx="32" cy="23" r="1.7" fill={colors.accent} />
          <circle cx="27" cy="33" r="2.2" fill={colors.accent} />
          <circle cx="34" cy="32" r="1.5" fill={colors.accent} />
        </svg>
      ) : (
        <svg viewBox="0 0 56 56" className="h-11 w-11">
          <ellipse cx="28" cy="44" rx="16" ry="3.2" fill={colors.plate} />
          <rect x="14" y="24" width="28" height="18" rx="3" fill={colors.body} />
          <rect x="14" y="31" width="28" height="4.5" fill={colors.band} />
          <path d="M13 24c4-6 26-6 30 0v2H13z" fill={colors.cream} />
          <circle cx="28" cy="18.5" r="4.4" fill={colors.accent} />
          {category === "시그니처 딸기" ? <ellipse cx="28" cy="14.4" rx="2.2" ry="1.4" fill="#4f7a3e" /> : null}
        </svg>
      )}
    </span>
  );
}
