import type { MenuUnit } from "@/lib/types";

export const MENU_CATEGORIES = [
  "시그니처 딸기",
  "프리미엄 홀케이크",
  "스탠다드 홀케이크",
  "1호 케이크",
  "쿠키",
] as const;

export const SEED_MENU: Array<{
  name: string;
  category: (typeof MENU_CATEGORIES)[number];
  unitPrice: number;
  unit: MenuUnit;
  vatRate: number;
}> = [
  { name: "딸기 생크림", category: "시그니처 딸기", unitPrice: 63000, unit: "판", vatRate: 0.1 },
  { name: "딸기 티라미수", category: "시그니처 딸기", unitPrice: 63000, unit: "판", vatRate: 0.1 },
  { name: "딸기 퐁듀", category: "시그니처 딸기", unitPrice: 63000, unit: "판", vatRate: 0.1 },
  { name: "딸기 누텔라", category: "시그니처 딸기", unitPrice: 63000, unit: "판", vatRate: 0.1 },
  { name: "초코생딸기", category: "시그니처 딸기", unitPrice: 63000, unit: "판", vatRate: 0.1 },
  { name: "페레로 로쉐", category: "프리미엄 홀케이크", unitPrice: 50000, unit: "판", vatRate: 0.1 },
  { name: "돼지바", category: "프리미엄 홀케이크", unitPrice: 50000, unit: "판", vatRate: 0.1 },
  { name: "티라미수", category: "스탠다드 홀케이크", unitPrice: 45000, unit: "판", vatRate: 0.1 },
  { name: "레몬 케이크", category: "스탠다드 홀케이크", unitPrice: 45000, unit: "판", vatRate: 0.1 },
  { name: "마틸다", category: "스탠다드 홀케이크", unitPrice: 45000, unit: "판", vatRate: 0.1 },
  { name: "생크림", category: "스탠다드 홀케이크", unitPrice: 45000, unit: "판", vatRate: 0.1 },
  { name: "얼그레이 치즈", category: "스탠다드 홀케이크", unitPrice: 45000, unit: "판", vatRate: 0.1 },
  { name: "당근", category: "스탠다드 홀케이크", unitPrice: 45000, unit: "판", vatRate: 0.1 },
  { name: "흑임자 인절미", category: "스탠다드 홀케이크", unitPrice: 45000, unit: "판", vatRate: 0.1 },
  { name: "레드벨벳", category: "스탠다드 홀케이크", unitPrice: 45000, unit: "판", vatRate: 0.1 },
  { name: "페레로 로쉐 1호", category: "1호 케이크", unitPrice: 26000, unit: "판", vatRate: 0.1 },
  { name: "티라미수 1호", category: "1호 케이크", unitPrice: 24000, unit: "판", vatRate: 0.1 },
  { name: "마틸다 1호", category: "1호 케이크", unitPrice: 24000, unit: "판", vatRate: 0.1 },
  { name: "레몬 케이크 1호", category: "1호 케이크", unitPrice: 24000, unit: "판", vatRate: 0.1 },
  { name: "쿠키", category: "쿠키", unitPrice: 3500, unit: "개", vatRate: 0 },
];

export const SEED_PARTNERS = [
  { name: "샘플 카페 A", code: "1001" },
  { name: "샘플 카페 B", code: "1002" },
  { name: "서산 테스트 카페", code: "1003" },
] as const;

export const DEFAULT_ADMIN_PIN = "0000";
