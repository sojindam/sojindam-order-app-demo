import "server-only";
import { accessSync, constants, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { hashSecret, randomId, randomSecret, verifySecret } from "@/lib/crypto";
import { DEFAULT_ADMIN_PIN, SEED_MENU, SEED_PARTNERS } from "@/lib/seed";
import type {
  DailySummary,
  MenuItem,
  MenuUnit,
  MonthlySettlement,
  NotificationRecord,
  NotificationSettings,
  OrderLine,
  OrderNotifyEvent,
  OrderRecord,
  OrderStatus,
  PartnerRecord,
  ProductionRow,
  PublicPartner,
  SettlementRow,
  WebhookDeliveryLog,
} from "@/lib/types";

type SqlValue = string | number | null;

const globalForDb = globalThis as unknown as {
  sojindamDb?: DatabaseSync;
};

function ensureWritableDir(dir: string) {
  mkdirSync(dir, { recursive: true });
  accessSync(dir, constants.W_OK);
}

function dbPath() {
  if (process.env.SOJINDAM_DB_PATH) {
    const file = process.env.SOJINDAM_DB_PATH;
    ensureWritableDir(path.dirname(file));
    return file;
  }

  const preferredDir = path.join(process.cwd(), "data");
  try {
    ensureWritableDir(preferredDir);
    return path.join(preferredDir, "sojindam.sqlite");
  } catch {
    const fallbackDir = path.join(tmpdir(), "sojindam-data");
    ensureWritableDir(fallbackDir);
    return path.join(fallbackDir, "sojindam.sqlite");
  }
}

function nowIso() {
  return new Date().toISOString();
}

function asMenuItem(row: Record<string, SqlValue>): MenuItem {
  return {
    id: String(row.id),
    name: String(row.name),
    category: String(row.category),
    unitPrice: Number(row.unit_price),
    unit: row.unit as MenuUnit,
    vatRate: Number(row.vat_rate),
    available: Number(row.available) === 1,
    isSoldOut: Number(row.sold_out ?? 0) === 1,
    sortOrder: Number(row.sort_order),
  };
}

function asPartner(row: Record<string, SqlValue>): PartnerRecord {
  const code = row.code == null || row.code === "" ? null : String(row.code);
  return {
    id: String(row.id),
    name: String(row.name),
    code,
    active: Number(row.active) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function openDatabase(): DatabaseSync {
  const file = dbPath();
  mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  migrate(db);
  migrateSoldOutColumn(db);
  seedIfNeeded(db);
  migrateMenuCategories(db);
  dedupeStrawberryNutella(db);
  ensureCatalogMenu(db);
  migrateOrderCutoff(db);
  return db;
}

function migrate(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS partners (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code_salt TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      unit_price INTEGER NOT NULL,
      unit TEXT NOT NULL,
      vat_rate REAL NOT NULL,
      available INTEGER NOT NULL DEFAULT 1,
      sold_out INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      partner_id TEXT NOT NULL REFERENCES partners(id),
      delivery_date TEXT NOT NULL,
      status TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      cake_pans INTEGER NOT NULL,
      cookie_count INTEGER NOT NULL,
      supply_amount INTEGER NOT NULL,
      vat_amount INTEGER NOT NULL,
      grand_total INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      menu_item_id TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      unit_price INTEGER NOT NULL,
      unit TEXT NOT NULL,
      vat_rate REAL NOT NULL,
      quantity INTEGER NOT NULL,
      supply_amount INTEGER NOT NULL,
      vat_amount INTEGER NOT NULL,
      line_total INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_orders_delivery ON orders(delivery_date);
    CREATE INDEX IF NOT EXISTS idx_orders_partner ON orders(partner_id, delivery_date);
    CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      event TEXT NOT NULL,
      order_id TEXT NOT NULL,
      partner_name TEXT NOT NULL,
      delivery_date TEXT NOT NULL,
      item_summary TEXT NOT NULL,
      grand_total INTEGER NOT NULL,
      text TEXT NOT NULL,
      payload TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS webhook_deliveries (
      id TEXT PRIMARY KEY,
      event TEXT NOT NULL,
      url TEXT NOT NULL,
      http_status INTEGER,
      success INTEGER NOT NULL,
      error TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_created ON webhook_deliveries(created_at DESC);
  `);

  const partnerColumns = db.prepare("PRAGMA table_info(partners)").all() as Array<{ name: string }>;
  if (!partnerColumns.some((column) => column.name === "code")) {
    db.exec("ALTER TABLE partners ADD COLUMN code TEXT");
  }

}

const CATEGORY_RENAMES: Array<[string, string]> = [
  ["시그니처 딸기", "딸기"],
  ["프리미엄 홀케이크", "일반"],
  ["프리미엄", "일반"],
  ["스탠다드 홀케이크", "일반"],
  ["스탠다드", "일반"],
  ["1호 케이크", "1호"],
];

function migrateMenuCategories(db: DatabaseSync) {
  const updateMenu = db.prepare("UPDATE menu_items SET category = ?, updated_at = ? WHERE category = ?");
  const updateOrderItems = db.prepare("UPDATE order_items SET category = ? WHERE category = ?");
  const stamp = nowIso();
  for (const [from, to] of CATEGORY_RENAMES) {
    updateMenu.run(to, stamp, from);
    updateOrderItems.run(to, from);
  }
}

function dedupeStrawberryNutella(db: DatabaseSync) {
  const nutella = db.prepare("SELECT id FROM menu_items WHERE name = ?").get("딸기 누텔라") as { id: string } | undefined;
  const choco = db.prepare("SELECT id FROM menu_items WHERE name = ?").get("초코생딸기") as { id: string } | undefined;
  if (!nutella || !choco) return;

  const referenced = db.prepare("SELECT 1 AS found FROM order_items WHERE menu_item_id = ? LIMIT 1").get(choco.id) as
    | { found: number }
    | undefined;
  if (referenced) {
    db.prepare("UPDATE menu_items SET available = 0, updated_at = ? WHERE id = ?").run(nowIso(), choco.id);
    return;
  }
  db.prepare("DELETE FROM menu_items WHERE id = ?").run(choco.id);
}

function migrateSoldOutColumn(db: DatabaseSync) {
  const columns = db.prepare("PRAGMA table_info(menu_items)").all() as Array<{ name: string }>;
  if (columns.some((column) => column.name === "sold_out")) return;

  db.exec("ALTER TABLE menu_items ADD COLUMN sold_out INTEGER NOT NULL DEFAULT 0");
  // Previous admin toggle used available=0 as 품절 and hid the item.
  // Keep hidden duplicates hidden, and convert other unavailable rows into visible sold-out items.
  db.prepare(
    `UPDATE menu_items
     SET sold_out = 1, available = 1, updated_at = ?
     WHERE available = 0 AND name != ?`,
  ).run(nowIso(), "초코생딸기");
}

function ensureCatalogMenu(db: DatabaseSync) {
  const findByName = db.prepare("SELECT id FROM menu_items WHERE name = ?");
  const insert = db.prepare(`
    INSERT INTO menu_items
      (id, name, category, unit_price, unit, vat_rate, available, sort_order, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `);
  const updateSort = db.prepare("UPDATE menu_items SET sort_order = ?, category = ?, updated_at = ? WHERE id = ?");
  const stamp = nowIso();

  SEED_MENU.forEach((item, index) => {
    const existing = findByName.get(item.name) as { id: string } | undefined;
    if (!existing) {
      insert.run(
        randomId(),
        item.name,
        item.category,
        item.unitPrice,
        item.unit,
        item.vatRate,
        index + 1,
        stamp,
        stamp,
      );
      return;
    }
    updateSort.run(index + 1, item.category, stamp, existing.id);
  });
}

const DEFAULT_ORDER_CUTOFF = "15:00";
const LEGACY_ORDER_CUTOFFS = new Set(["18:00", "18", "18:00:00"]);

function migrateOrderCutoff(db: DatabaseSync) {
  const current = getSetting(db, "order_cutoff");
  if (!current || LEGACY_ORDER_CUTOFFS.has(current)) {
    setSetting(db, "order_cutoff", DEFAULT_ORDER_CUTOFF);
  }
}

export function getOrderCutoff(): string {
  migrateOrderCutoff(getDb());
  return getSetting(getDb(), "order_cutoff") ?? DEFAULT_ORDER_CUTOFF;
}

function getSetting(db: DatabaseSync, key: string): string | null {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

function setSetting(db: DatabaseSync, key: string, value: string) {
  db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, value);
}

function seedIfNeeded(db: DatabaseSync) {
  if (!getSetting(db, "session_secret")) {
    setSetting(db, "session_secret", randomSecret());
  }

  if (!getSetting(db, "admin_pin_hash")) {
    const hashed = hashSecret(DEFAULT_ADMIN_PIN);
    setSetting(db, "admin_pin_salt", hashed.salt);
    setSetting(db, "admin_pin_hash", hashed.hash);
  }

  const menuCount = db.prepare("SELECT COUNT(*) AS count FROM menu_items").get() as { count: number };
  if (Number(menuCount.count) === 0) {
    const insert = db.prepare(`
      INSERT INTO menu_items
        (id, name, category, unit_price, unit, vat_rate, available, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `);
    const stamp = nowIso();
    SEED_MENU.forEach((item, index) => {
      insert.run(
        randomId(),
        item.name,
        item.category,
        item.unitPrice,
        item.unit,
        item.vatRate,
        index + 1,
        stamp,
        stamp,
      );
    });
  }

  const partnerCount = db.prepare("SELECT COUNT(*) AS count FROM partners").get() as { count: number };
  if (Number(partnerCount.count) === 0) {
    const insert = db.prepare(`
      INSERT INTO partners (id, name, code, code_salt, code_hash, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `);
    const stamp = nowIso();
    for (const partner of SEED_PARTNERS) {
      const hashed = hashSecret(partner.code);
      insert.run(randomId(), partner.name, partner.code, hashed.salt, hashed.hash, stamp, stamp);
    }
  }

  backfillPartnerCodes(db);
}

function backfillPartnerCodes(db: DatabaseSync) {
  const rows = db
    .prepare("SELECT id, name, code, code_salt, code_hash FROM partners")
    .all() as Array<{ id: string; name: string; code: string | null; code_salt: string; code_hash: string }>;
  const update = db.prepare("UPDATE partners SET code = ? WHERE id = ?");
  for (const row of rows) {
    if (row.code) continue;
    const seed = SEED_PARTNERS.find((partner) => partner.name === row.name);
    if (!seed) continue;
    if (verifySecret(seed.code, row.code_salt, row.code_hash)) {
      update.run(seed.code, row.id);
    }
  }
}

export function getDb(): DatabaseSync {
  if (!globalForDb.sojindamDb) {
    globalForDb.sojindamDb = openDatabase();
  }
  return globalForDb.sojindamDb;
}

export function withTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn(db);
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function getSessionSecret(): string {
  const secret = getSetting(getDb(), "session_secret");
  if (!secret) throw new Error("세션 비밀값이 없습니다.");
  return secret;
}

export function getAdminPinRecord(): { salt: string; hash: string } {
  const db = getDb();
  const salt = getSetting(db, "admin_pin_salt");
  const hash = getSetting(db, "admin_pin_hash");
  if (!salt || !hash) throw new Error("관리자 PIN이 설정되지 않았습니다.");
  return { salt, hash };
}

export function updateAdminPin(pin: string) {
  const hashed = hashSecret(pin);
  const db = getDb();
  setSetting(db, "admin_pin_salt", hashed.salt);
  setSetting(db, "admin_pin_hash", hashed.hash);
}

export function listPublicPartners(): PublicPartner[] {
  return (
    getDb()
      .prepare("SELECT id, name FROM partners WHERE active = 1 ORDER BY name COLLATE NOCASE")
      .all() as Array<{ id: string; name: string }>
  ).map((row) => ({ id: row.id, name: row.name }));
}

export function listPartners(): PartnerRecord[] {
  return (
    getDb()
      .prepare("SELECT id, name, code, active, created_at, updated_at FROM partners ORDER BY name COLLATE NOCASE")
      .all() as Array<Record<string, SqlValue>>
  ).map(asPartner);
}

export function getPartnerAuth(partnerId: string) {
  return getDb()
    .prepare(
      "SELECT id, name, code_salt, code_hash, active FROM partners WHERE id = ?",
    )
    .get(partnerId) as
    | { id: string; name: string; code_salt: string; code_hash: string; active: number }
    | undefined;
}

export function findPartnerByCode(code: string, verify: (salt: string, hash: string) => boolean) {
  const rows = getDb()
    .prepare("SELECT id, name, code_salt, code_hash, active FROM partners WHERE active = 1")
    .all() as Array<{
    id: string;
    name: string;
    code_salt: string;
    code_hash: string;
    active: number;
  }>;
  return rows.find((row) => verify(row.code_salt, row.code_hash)) ?? null;
}

export function getPartner(partnerId: string): PartnerRecord | null {
  const row = getDb()
    .prepare("SELECT id, name, code, active, created_at, updated_at FROM partners WHERE id = ?")
    .get(partnerId) as Record<string, SqlValue> | undefined;
  return row ? asPartner(row) : null;
}

export function createPartner(name: string, code: string): PartnerRecord {
  const hashed = hashSecret(code);
  const id = randomId();
  const stamp = nowIso();
  getDb()
    .prepare(
      `INSERT INTO partners (id, name, code, code_salt, code_hash, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
    )
    .run(id, name, code, hashed.salt, hashed.hash, stamp, stamp);
  return getPartner(id)!;
}

export function updatePartner(
  id: string,
  patch: { name?: string; code?: string; active?: boolean },
): PartnerRecord | null {
  const current = getPartner(id);
  if (!current) return null;
  const stamp = nowIso();
  if (patch.code) {
    const hashed = hashSecret(patch.code);
    getDb()
      .prepare(
        `UPDATE partners
         SET name = ?, code = ?, code_salt = ?, code_hash = ?, active = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        patch.name ?? current.name,
        patch.code,
        hashed.salt,
        hashed.hash,
        patch.active === undefined ? (current.active ? 1 : 0) : patch.active ? 1 : 0,
        stamp,
        id,
      );
  } else {
    getDb()
      .prepare("UPDATE partners SET name = ?, active = ?, updated_at = ? WHERE id = ?")
      .run(
        patch.name ?? current.name,
        patch.active === undefined ? (current.active ? 1 : 0) : patch.active ? 1 : 0,
        stamp,
        id,
      );
  }
  return getPartner(id);
}

export function listMenu(includeHidden = false): MenuItem[] {
  const sql = includeHidden
    ? "SELECT * FROM menu_items ORDER BY sort_order, name"
    : "SELECT * FROM menu_items WHERE available = 1 ORDER BY sort_order, name";
  return (getDb().prepare(sql).all() as Array<Record<string, SqlValue>>).map(asMenuItem);
}

export function getMenuItem(id: string): MenuItem | null {
  const row = getDb().prepare("SELECT * FROM menu_items WHERE id = ?").get(id) as
    | Record<string, SqlValue>
    | undefined;
  return row ? asMenuItem(row) : null;
}

export function createMenuItem(input: {
  name: string;
  category: string;
  unitPrice: number;
  unit: MenuUnit;
  vatRate: number;
  available: boolean;
  isSoldOut?: boolean;
}): MenuItem {
  const id = randomId();
  const stamp = nowIso();
  const maxSort = getDb().prepare("SELECT COALESCE(MAX(sort_order), 0) AS max FROM menu_items").get() as {
    max: number;
  };
  getDb()
    .prepare(
      `INSERT INTO menu_items
        (id, name, category, unit_price, unit, vat_rate, available, sold_out, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      input.name,
      input.category,
      input.unitPrice,
      input.unit,
      input.vatRate,
      input.available ? 1 : 0,
      input.isSoldOut ? 1 : 0,
      Number(maxSort.max) + 1,
      stamp,
      stamp,
    );
  return getMenuItem(id)!;
}

export function updateMenuItem(
  id: string,
  patch: Partial<{
    name: string;
    category: string;
    unitPrice: number;
    unit: MenuUnit;
    vatRate: number;
    available: boolean;
    isSoldOut: boolean;
    sortOrder: number;
  }>,
): MenuItem | null {
  const current = getMenuItem(id);
  if (!current) return null;
  getDb()
    .prepare(
      `UPDATE menu_items
       SET name = ?, category = ?, unit_price = ?, unit = ?, vat_rate = ?, available = ?, sold_out = ?, sort_order = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      patch.name ?? current.name,
      patch.category ?? current.category,
      patch.unitPrice ?? current.unitPrice,
      patch.unit ?? current.unit,
      patch.vatRate ?? current.vatRate,
      (patch.available ?? current.available) ? 1 : 0,
      (patch.isSoldOut ?? current.isSoldOut) ? 1 : 0,
      patch.sortOrder ?? current.sortOrder,
      nowIso(),
      id,
    );
  return getMenuItem(id);
}

function loadOrderItems(orderId: string): OrderLine[] {
  return (
    getDb()
      .prepare("SELECT * FROM order_items WHERE order_id = ? ORDER BY name")
      .all(orderId) as Array<Record<string, SqlValue>>
  ).map((row) => ({
    menuItemId: String(row.menu_item_id),
    name: String(row.name),
    category: String(row.category),
    unitPrice: Number(row.unit_price),
    unit: row.unit as MenuUnit,
    vatRate: Number(row.vat_rate),
    quantity: Number(row.quantity),
    supplyAmount: Number(row.supply_amount),
    vatAmount: Number(row.vat_amount),
    lineTotal: Number(row.line_total),
  }));
}

function asOrder(row: Record<string, SqlValue>): OrderRecord {
  return {
    id: String(row.id),
    partnerId: String(row.partner_id),
    partnerName: String(row.partner_name),
    deliveryDate: String(row.delivery_date),
    status: row.status as OrderStatus,
    note: String(row.note ?? ""),
    cakePans: Number(row.cake_pans),
    cookieCount: Number(row.cookie_count),
    supplyAmount: Number(row.supply_amount),
    vatAmount: Number(row.vat_amount),
    grandTotal: Number(row.grand_total),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    items: loadOrderItems(String(row.id)),
  };
}

const ORDER_SELECT = `
  SELECT orders.*, partners.name AS partner_name
  FROM orders
  JOIN partners ON partners.id = orders.partner_id
`;

export function getOrder(id: string): OrderRecord | null {
  const row = getDb().prepare(`${ORDER_SELECT} WHERE orders.id = ?`).get(id) as
    | Record<string, SqlValue>
    | undefined;
  return row ? asOrder(row) : null;
}

export function listPartnerOrders(partnerId: string): OrderRecord[] {
  return (
    getDb()
      .prepare(`${ORDER_SELECT} WHERE orders.partner_id = ? ORDER BY orders.delivery_date DESC, orders.created_at DESC`)
      .all(partnerId) as Array<Record<string, SqlValue>>
  ).map(asOrder);
}

export function findOpenOrder(partnerId: string, deliveryDate: string): OrderRecord | null {
  const row = getDb()
    .prepare(
      `${ORDER_SELECT}
       WHERE orders.partner_id = ? AND orders.delivery_date = ? AND orders.status = '접수됨'
       ORDER BY orders.created_at DESC LIMIT 1`,
    )
    .get(partnerId, deliveryDate) as Record<string, SqlValue> | undefined;
  return row ? asOrder(row) : null;
}

export function insertOrder(input: {
  partnerId: string;
  deliveryDate: string;
  note: string;
  cakePans: number;
  cookieCount: number;
  supplyAmount: number;
  vatAmount: number;
  grandTotal: number;
  items: OrderLine[];
}): OrderRecord {
  const id = randomId();
  const stamp = nowIso();
  withTransaction((db) => {
    db.prepare(
      `INSERT INTO orders
        (id, partner_id, delivery_date, status, note, cake_pans, cookie_count, supply_amount, vat_amount, grand_total, created_at, updated_at)
       VALUES (?, ?, ?, '접수됨', ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.partnerId,
      input.deliveryDate,
      input.note,
      input.cakePans,
      input.cookieCount,
      input.supplyAmount,
      input.vatAmount,
      input.grandTotal,
      stamp,
      stamp,
    );
    const insertItem = db.prepare(
      `INSERT INTO order_items
        (id, order_id, menu_item_id, name, category, unit_price, unit, vat_rate, quantity, supply_amount, vat_amount, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const item of input.items) {
      insertItem.run(
        randomId(),
        id,
        item.menuItemId,
        item.name,
        item.category,
        item.unitPrice,
        item.unit,
        item.vatRate,
        item.quantity,
        item.supplyAmount,
        item.vatAmount,
        item.lineTotal,
      );
    }
  });
  return getOrder(id)!;
}

export function replaceOrder(
  orderId: string,
  input: {
    deliveryDate: string;
    note: string;
    cakePans: number;
    cookieCount: number;
    supplyAmount: number;
    vatAmount: number;
    grandTotal: number;
    items: OrderLine[];
  },
): OrderRecord {
  const stamp = nowIso();
  withTransaction((db) => {
    db.prepare(
      `UPDATE orders
       SET delivery_date = ?, note = ?, cake_pans = ?, cookie_count = ?, supply_amount = ?, vat_amount = ?, grand_total = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      input.deliveryDate,
      input.note,
      input.cakePans,
      input.cookieCount,
      input.supplyAmount,
      input.vatAmount,
      input.grandTotal,
      stamp,
      orderId,
    );
    db.prepare("DELETE FROM order_items WHERE order_id = ?").run(orderId);
    const insertItem = db.prepare(
      `INSERT INTO order_items
        (id, order_id, menu_item_id, name, category, unit_price, unit, vat_rate, quantity, supply_amount, vat_amount, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const item of input.items) {
      insertItem.run(
        randomId(),
        orderId,
        item.menuItemId,
        item.name,
        item.category,
        item.unitPrice,
        item.unit,
        item.vatRate,
        item.quantity,
        item.supplyAmount,
        item.vatAmount,
        item.lineTotal,
      );
    }
  });
  return getOrder(orderId)!;
}

export function updateOrderStatus(orderId: string, status: OrderStatus): OrderRecord | null {
  const current = getOrder(orderId);
  if (!current) return null;
  getDb()
    .prepare("UPDATE orders SET status = ?, updated_at = ? WHERE id = ?")
    .run(status, nowIso(), orderId);
  return getOrder(orderId);
}

export function getDailySummary(date: string): DailySummary {
  const orders = (
    getDb()
      .prepare(`${ORDER_SELECT} WHERE orders.delivery_date = ? ORDER BY partners.name, orders.created_at`)
      .all(date) as Array<Record<string, SqlValue>>
  ).map(asOrder);

  const active = orders.filter((order) => order.status !== "취소");
  const productionMap = new Map<string, ProductionRow>();
  for (const order of active) {
    for (const item of order.items) {
      const current = productionMap.get(item.menuItemId) ?? {
        menuItemId: item.menuItemId,
        name: item.name,
        category: item.category,
        unit: item.unit,
        quantity: 0,
      };
      current.quantity += item.quantity;
      productionMap.set(item.menuItemId, current);
    }
  }

  const production = [...productionMap.values()].sort((a, b) => a.name.localeCompare(b.name, "ko"));
  return {
    date,
    orderCount: active.length,
    cakePans: active.reduce((sum, order) => sum + order.cakePans, 0),
    cookieCount: active.reduce((sum, order) => sum + order.cookieCount, 0),
    supplyAmount: active.reduce((sum, order) => sum + order.supplyAmount, 0),
    vatAmount: active.reduce((sum, order) => sum + order.vatAmount, 0),
    grandTotal: active.reduce((sum, order) => sum + order.grandTotal, 0),
    production,
    orders,
  };
}

export function getMonthlySettlement(month: string): MonthlySettlement {
  const start = `${month}-01`;
  const end = `${month}-31`;
  const rows = getDb()
    .prepare(
      `SELECT
         partners.id AS partner_id,
         partners.name AS partner_name,
         COUNT(orders.id) AS order_count,
         COALESCE(SUM(orders.cake_pans), 0) AS cake_pans,
         COALESCE(SUM(orders.cookie_count), 0) AS cookie_count,
         COALESCE(SUM(orders.supply_amount), 0) AS supply_amount,
         COALESCE(SUM(orders.vat_amount), 0) AS vat_amount,
         COALESCE(SUM(orders.grand_total), 0) AS grand_total
       FROM orders
       JOIN partners ON partners.id = orders.partner_id
       WHERE orders.delivery_date >= ? AND orders.delivery_date <= ? AND orders.status != '취소'
       GROUP BY partners.id, partners.name
       ORDER BY partners.name COLLATE NOCASE`,
    )
    .all(start, end) as Array<Record<string, SqlValue>>;

  const mapped: SettlementRow[] = rows.map((row) => ({
    partnerId: String(row.partner_id),
    partnerName: String(row.partner_name),
    orderCount: Number(row.order_count),
    cakePans: Number(row.cake_pans),
    cookieCount: Number(row.cookie_count),
    supplyAmount: Number(row.supply_amount),
    vatAmount: Number(row.vat_amount),
    grandTotal: Number(row.grand_total),
  }));

  const totals = mapped.reduce(
    (acc, row) => {
      acc.orderCount += row.orderCount;
      acc.cakePans += row.cakePans;
      acc.cookieCount += row.cookieCount;
      acc.supplyAmount += row.supplyAmount;
      acc.vatAmount += row.vatAmount;
      acc.grandTotal += row.grandTotal;
      return acc;
    },
    {
      orderCount: 0,
      cakePans: 0,
      cookieCount: 0,
      supplyAmount: 0,
      vatAmount: 0,
      grandTotal: 0,
    },
  );

  return { month, rows: mapped, totals };
}

export function listSettlementDetails(month: string) {
  const start = `${month}-01`;
  const end = `${month}-31`;
  return getDb()
    .prepare(
      `SELECT
         orders.delivery_date,
         partners.name AS partner_name,
         order_items.name AS item_name,
         order_items.quantity,
         order_items.unit,
         order_items.unit_price,
         order_items.supply_amount,
         order_items.vat_amount,
         order_items.line_total,
         orders.status
       FROM order_items
       JOIN orders ON orders.id = order_items.order_id
       JOIN partners ON partners.id = orders.partner_id
       WHERE orders.delivery_date >= ? AND orders.delivery_date <= ? AND orders.status != '취소'
       ORDER BY orders.delivery_date, partners.name, order_items.name`,
    )
    .all(start, end) as Array<Record<string, SqlValue>>;
}

function asNotification(row: Record<string, SqlValue>): NotificationRecord {
  return {
    id: String(row.id),
    event: row.event as OrderNotifyEvent,
    orderId: String(row.order_id),
    partnerName: String(row.partner_name),
    deliveryDate: String(row.delivery_date),
    itemSummary: String(row.item_summary),
    grandTotal: Number(row.grand_total),
    text: String(row.text),
    read: Number(row.read) === 1,
    createdAt: String(row.created_at),
  };
}

export function insertNotification(input: {
  event: OrderNotifyEvent;
  orderId: string;
  partnerName: string;
  deliveryDate: string;
  itemSummary: string;
  grandTotal: number;
  text: string;
  payload: string;
}): NotificationRecord {
  const id = randomId();
  const stamp = nowIso();
  getDb()
    .prepare(
      `INSERT INTO notifications
        (id, event, order_id, partner_name, delivery_date, item_summary, grand_total, text, payload, read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    )
    .run(
      id,
      input.event,
      input.orderId,
      input.partnerName,
      input.deliveryDate,
      input.itemSummary,
      input.grandTotal,
      input.text,
      input.payload,
      stamp,
    );
  return getNotification(id)!;
}

export function getNotification(id: string): NotificationRecord | null {
  const row = getDb().prepare("SELECT * FROM notifications WHERE id = ?").get(id) as
    | Record<string, SqlValue>
    | undefined;
  return row ? asNotification(row) : null;
}

export function listNotifications(limit = 30): NotificationRecord[] {
  return (
    getDb()
      .prepare("SELECT * FROM notifications ORDER BY created_at DESC LIMIT ?")
      .all(limit) as Array<Record<string, SqlValue>>
  ).map(asNotification);
}

export function countUnreadNotifications(): number {
  const row = getDb().prepare("SELECT COUNT(*) AS count FROM notifications WHERE read = 0").get() as {
    count: number;
  };
  return Number(row.count);
}

export function markNotificationRead(id: string): NotificationRecord | null {
  getDb().prepare("UPDATE notifications SET read = 1 WHERE id = ?").run(id);
  return getNotification(id);
}

export function markAllNotificationsRead() {
  getDb().prepare("UPDATE notifications SET read = 1 WHERE read = 0").run();
}

function settingFlag(key: string, fallback: boolean) {
  const value = getSetting(getDb(), key);
  if (value === null) return fallback;
  return value === "1";
}

export function getNotificationSettings(): NotificationSettings {
  const db = getDb();
  return {
    webhookUrl: getSetting(db, "webhook_url") ?? "",
    webhookSecretSet: Boolean(getSetting(db, "webhook_secret")),
    onCreated: settingFlag("webhook_on_created", true),
    onUpdated: settingFlag("webhook_on_updated", true),
    onCanceled: settingFlag("webhook_on_canceled", true),
  };
}

export function getWebhookSecret(): string {
  return getSetting(getDb(), "webhook_secret") ?? "";
}

export function saveNotificationSettings(input: {
  webhookUrl: string;
  webhookSecret?: string;
  clearSecret?: boolean;
  onCreated: boolean;
  onUpdated: boolean;
  onCanceled: boolean;
}) {
  const db = getDb();
  setSetting(db, "webhook_url", input.webhookUrl);
  if (input.clearSecret) setSetting(db, "webhook_secret", "");
  else if (typeof input.webhookSecret === "string" && input.webhookSecret.length > 0) {
    setSetting(db, "webhook_secret", input.webhookSecret);
  }
  setSetting(db, "webhook_on_created", input.onCreated ? "1" : "0");
  setSetting(db, "webhook_on_updated", input.onUpdated ? "1" : "0");
  setSetting(db, "webhook_on_canceled", input.onCanceled ? "1" : "0");
}

export function insertWebhookDelivery(input: {
  event: string;
  url: string;
  httpStatus: number | null;
  success: boolean;
  error: string;
}): WebhookDeliveryLog {
  const id = randomId();
  const stamp = nowIso();
  getDb()
    .prepare(
      `INSERT INTO webhook_deliveries (id, event, url, http_status, success, error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, input.event, input.url, input.httpStatus, input.success ? 1 : 0, input.error, stamp);
  return {
    id,
    event: input.event,
    url: input.url,
    httpStatus: input.httpStatus,
    success: input.success,
    error: input.error,
    createdAt: stamp,
  };
}

export function listWebhookDeliveries(limit = 10): WebhookDeliveryLog[] {
  return (
    getDb()
      .prepare("SELECT * FROM webhook_deliveries ORDER BY created_at DESC LIMIT ?")
      .all(limit) as Array<Record<string, SqlValue>>
  ).map((row) => ({
    id: String(row.id),
    event: String(row.event),
    url: String(row.url),
    httpStatus: row.http_status === null ? null : Number(row.http_status),
    success: Number(row.success) === 1,
    error: String(row.error ?? ""),
    createdAt: String(row.created_at),
  }));
}
