import type { MenuUnit } from "@/lib/types";

export const MENU_CATEGORIES = ["딸기", "일반", "1호", "쿠키"] as const;

export const SEED_MENU: Array<{
  name: string;
  category: (typeof MENU_CATEGORIES)[number];
  unitPrice: number;
  unit: MenuUnit;
  vatRate: number;
}> = [
  { name: "딸기 생크림", category: "딸기", unitPrice: 63000, unit: "판", vatRate: 0.1 },
  { name: "딸기 티라미수", category: "딸기", unitPrice: 63000, unit: "판", vatRate: 0.1 },
  { name: "딸기 퐁듀", category: "딸기", unitPrice: 63000, unit: "판", vatRate: 0.1 },
  { name: "딸기 누텔라", category: "딸기", unitPrice: 63000, unit: "판", vatRate: 0.1 },
  { name: "페레로 로쉐", category: "일반", unitPrice: 50000, unit: "판", vatRate: 0.1 },
  { name: "돼지바", category: "일반", unitPrice: 50000, unit: "판", vatRate: 0.1 },
  { name: "티라미수", category: "일반", unitPrice: 45000, unit: "판", vatRate: 0.1 },
  { name: "레몬 케이크", category: "일반", unitPrice: 45000, unit: "판", vatRate: 0.1 },
  { name: "마틸다", category: "일반", unitPrice: 45000, unit: "판", vatRate: 0.1 },
  { name: "생크림", category: "일반", unitPrice: 45000, unit: "판", vatRate: 0.1 },
  { name: "얼그레이 치즈", category: "일반", unitPrice: 45000, unit: "판", vatRate: 0.1 },
  { name: "당근", category: "일반", unitPrice: 45000, unit: "판", vatRate: 0.1 },
  { name: "흑임자 인절미", category: "일반", unitPrice: 45000, unit: "판", vatRate: 0.1 },
  { name: "레드벨벳", category: "일반", unitPrice: 45000, unit: "판", vatRate: 0.1 },
  { name: "딸기 생크림 1호", category: "1호", unitPrice: 32000, unit: "판", vatRate: 0.1 },
  { name: "딸기 티라미수 1호", category: "1호", unitPrice: 32000, unit: "판", vatRate: 0.1 },
  { name: "딸기 퐁듀 1호", category: "1호", unitPrice: 32000, unit: "판", vatRate: 0.1 },
  { name: "딸기 누텔라 1호", category: "1호", unitPrice: 32000, unit: "판", vatRate: 0.1 },
  { name: "페레로 로쉐 1호", category: "1호", unitPrice: 26000, unit: "판", vatRate: 0.1 },
  { name: "돼지바 1호", category: "1호", unitPrice: 26000, unit: "판", vatRate: 0.1 },
  { name: "티라미수 1호", category: "1호", unitPrice: 24000, unit: "판", vatRate: 0.1 },
  { name: "레몬 케이크 1호", category: "1호", unitPrice: 24000, unit: "판", vatRate: 0.1 },
  { name: "마틸다 1호", category: "1호", unitPrice: 24000, unit: "판", vatRate: 0.1 },
  { name: "생크림 1호", category: "1호", unitPrice: 24000, unit: "판", vatRate: 0.1 },
  { name: "얼그레이 치즈 1호", category: "1호", unitPrice: 24000, unit: "판", vatRate: 0.1 },
  { name: "당근 1호", category: "1호", unitPrice: 24000, unit: "판", vatRate: 0.1 },
  { name: "흑임자 인절미 1호", category: "1호", unitPrice: 24000, unit: "판", vatRate: 0.1 },
  { name: "레드벨벳 1호", category: "1호", unitPrice: 24000, unit: "판", vatRate: 0.1 },
  { name: "쿠키", category: "쿠키", unitPrice: 3500, unit: "개", vatRate: 0 },
];

export const SEED_PARTNERS = [
  { name: "샘플 카페 A", code: "1001" },
  { name: "샘플 카페 B", code: "1002" },
  { name: "서산 테스트 카페", code: "1003" },
] as const;

export const DEFAULT_ADMIN_PIN = "0000";
