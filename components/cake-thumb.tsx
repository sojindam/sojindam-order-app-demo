type Palette = { plate: string; body: string; band: string; cream: string; accent: string; leaf?: string };

const FLAVOR_PALETTE: Array<{ match: (name: string, category: string) => boolean; colors: Palette }> = [
  {
    match: (name, category) => category === "쿠키" || name === "쿠키",
    colors: { plate: "#e6cba8", body: "#e8b56a", band: "#c9843d", cream: "#f3d7a4", accent: "#8f4f1d" },
  },
  {
    match: (name) => name.includes("딸기"),
    colors: { plate: "#e8c9a4", body: "#fff6ee", band: "#e15b63", cream: "#ffe8e4", accent: "#c43a40", leaf: "#4f7a3e" },
  },
  {
    match: (name) => name.includes("페레로") || name.includes("누텔라") || name.includes("마틸다") || name.includes("돼지바"),
    colors: { plate: "#d7b48a", body: "#fff8ef", band: "#6b3d2e", cream: "#f3e0c8", accent: "#c9843d" },
  },
  {
    match: (name) => name.includes("레몬"),
    colors: { plate: "#e6d39a", body: "#fffdf4", band: "#e2c15a", cream: "#fff6d2", accent: "#c9a227" },
  },
  {
    match: (name) => name.includes("티라미수") || name.includes("얼그레이"),
    colors: { plate: "#d8c2a4", body: "#fff8ef", band: "#8a6244", cream: "#f0e0cc", accent: "#6b4630" },
  },
  {
    match: (name) => name.includes("당근"),
    colors: { plate: "#e2c7a6", body: "#fffaf4", band: "#d9843a", cream: "#ffe4c8", accent: "#c4652a" },
  },
  {
    match: (name) => name.includes("흑임자"),
    colors: { plate: "#d9cbb8", body: "#f7f1e8", band: "#5c5348", cream: "#ece4d8", accent: "#3f3933" },
  },
  {
    match: (name) => name.includes("레드벨벳"),
    colors: { plate: "#e8c9a4", body: "#fff6f4", band: "#b4232c", cream: "#f8d9d6", accent: "#8f1d24" },
  },
  {
    match: (name) => name.includes("생크림"),
    colors: { plate: "#e8d0b4", body: "#fffdf8", band: "#f0e2cc", cream: "#fff8ee", accent: "#d9b07a" },
  },
];

const FALLBACK: Palette = { plate: "#e2c7a6", body: "#fffaf4", band: "#d9b07a", cream: "#fff1dc", accent: "#b86a2e" };

function paletteFor(name: string, category: string): Palette {
  return FLAVOR_PALETTE.find((entry) => entry.match(name, category))?.colors ?? FALLBACK;
}

export function CakeThumb({ category, name }: { category: string; name: string }) {
  const colors = paletteFor(name, category);
  const cookie = category === "쿠키" || name === "쿠키";
  const mini = category === "1호" || name.includes("1호");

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
          <ellipse cx="28" cy={mini ? 43 : 44} rx={mini ? 13 : 16} ry="3.2" fill={colors.plate} />
          <rect x={mini ? 17 : 14} y={mini ? 26 : 24} width={mini ? 22 : 28} height={mini ? 15 : 18} rx="3" fill={colors.body} />
          <rect x={mini ? 17 : 14} y={mini ? 32 : 31} width={mini ? 22 : 28} height="4.5" fill={colors.band} />
          <path d={mini ? "M16 26c3-5 21-5 24 0v2H16z" : "M13 24c4-6 26-6 30 0v2H13z"} fill={colors.cream} />
          <circle cx="28" cy={mini ? 20.5 : 18.5} r={mini ? 3.8 : 4.4} fill={colors.accent} />
          {colors.leaf ? <ellipse cx="28" cy={mini ? 16.8 : 14.4} rx="2.2" ry="1.4" fill={colors.leaf} /> : null}
        </svg>
      )}
    </span>
  );
}
