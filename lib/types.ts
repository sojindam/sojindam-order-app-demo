export type OrderStatus = "입금 대기" | "접수됨" | "확인완료" | "납품완료" | "취소";

export type MenuUnit = "판" | "개";

export type MenuCategory = "딸기" | "일반" | "1호" | "쿠키";

export type SessionRole = "partner" | "admin";

export type SessionPayload = {
  role: SessionRole;
  partnerId?: string;
  exp: number;
};

export type PublicPartner = {
  id: string;
  name: string;
};

export type PartnerRecord = {
  id: string;
  name: string;
  code: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type MenuItem = {
  id: string;
  name: string;
  category: string;
  unitPrice: number;
  unit: MenuUnit;
  vatRate: number;
  available: boolean;
  isSoldOut: boolean;
  sortOrder: number;
  imageUrl: string | null;
};

export type OrderLine = {
  menuItemId: string;
  name: string;
  category: string;
  unitPrice: number;
  unit: MenuUnit;
  vatRate: number;
  quantity: number;
  supplyAmount: number;
  vatAmount: number;
  lineTotal: number;
};

export type OrderTotals = {
  cakePans: number;
  cookieCount: number;
  supplyAmount: number;
  vatAmount: number;
  grandTotal: number;
};

export type OrderRecord = {
  id: string;
  partnerId: string;
  partnerName: string;
  deliveryDate: string;
  status: OrderStatus;
  note: string;
  cakePans: number;
  cookieCount: number;
  supplyAmount: number;
  vatAmount: number;
  grandTotal: number;
  createdAt: string;
  updatedAt: string;
  depositReportedAt: string | null;
  depositDepositorName: string | null;
  depositConfirmedAt: string | null;
  items: OrderLine[];
};

export type DepositSettings = {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  guideNote: string;
};

export type ProductionRow = {
  menuItemId: string;
  name: string;
  category: string;
  unit: MenuUnit;
  quantity: number;
};

export type DailySummary = {
  date: string;
  orderCount: number;
  cakePans: number;
  cookieCount: number;
  supplyAmount: number;
  vatAmount: number;
  grandTotal: number;
  production: ProductionRow[];
  orders: OrderRecord[];
};

export type SettlementItemRow = {
  menuItemId: string;
  name: string;
  category: string;
  unit: MenuUnit;
  quantity: number;
  lineTotal: number;
};

export type SettlementRow = {
  partnerId: string;
  partnerName: string;
  orderCount: number;
  cakePans: number;
  cookieCount: number;
  supplyAmount: number;
  vatAmount: number;
  grandTotal: number;
  items: SettlementItemRow[];
};

export type MonthlySettlement = {
  month: string;
  rows: SettlementRow[];
  totals: Omit<SettlementRow, "partnerId" | "partnerName" | "items">;
  itemTotals: SettlementItemRow[];
};

export type OrderNotifyEvent =
  | "order_created"
  | "order_updated"
  | "order_confirmed"
  | "order_status_changed"
  | "order_canceled"
  | "deposit_reported";

export type NotificationRecord = {
  id: string;
  event: OrderNotifyEvent;
  orderId: string;
  partnerName: string;
  deliveryDate: string;
  itemSummary: string;
  grandTotal: number;
  text: string;
  read: boolean;
  createdAt: string;
};

export type NotificationSettings = {
  webhookUrl: string;
  webhookSecretSet: boolean;
  onCreated: boolean;
  onUpdated: boolean;
  onCanceled: boolean;
};

export type WebhookDeliveryLog = {
  id: string;
  event: string;
  url: string;
  httpStatus: number | null;
  success: boolean;
  error: string;
  createdAt: string;
};

export type OrderNotifyPayload = {
  event: OrderNotifyEvent | "test";
  order_id: string;
  partner_name: string;
  delivery_date: string;
  cake_pans: number;
  cookie_count: number;
  supply_total: number;
  vat_total: number;
  grand_total: number;
  items: Array<{ name: string; quantity: number; unit: string }>;
  memo: string;
  status: string;
  created_at: string;
  text: string;
};
