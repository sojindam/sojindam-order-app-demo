import "server-only";
import { createHash } from "node:crypto";
import { hashSecret, randomId, randomSecret, verifySecret } from "@/lib/crypto";
import { defaultCakePhoto, normalizeMenuImageUrl } from "@/lib/menu-images";
import { DEFAULT_ADMIN_PIN, SEED_MENU, SEED_PARTNERS } from "@/lib/seed";
import {
  ensureSqlReady,
  execute,
  exec,
  getDbKind,
  query,
  queryOne,
  setSqlInitializer,
  withTransaction,
  type SqlRow,
} from "@/lib/sql";
import type {
  DailySummary,
  DepositSettings,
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
  SessionPayload,
  SessionRole,
  SettlementItemRow,
  SettlementRow,
  WebhookDeliveryLog,
} from "@/lib/types";
import { sortOrderItems } from "@/lib/format";
import {
  CONFIRMED_LEDGER_STATUSES,
  OPEN_ORDER_STATUSES,
  PARTNER_CANCELABLE_STATUSES,
  STATUS_AWAITING_DEPOSIT,
  STATUS_CANCELED,
  STATUS_CONFIRMED,
  isConfirmedLedgerStatus,
} from "@/lib/deposit";

function nowIso() {
  return new Date().toISOString();
}

function asMenuItem(row: SqlRow): MenuItem {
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
    imageUrl: row.image_url == null || row.image_url === "" ? null : String(row.image_url),
  };
}

function asPartner(row: SqlRow): PartnerRecord {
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

async function migrate() {
  await exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS partners (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT,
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
      vat_rate DOUBLE PRECISION NOT NULL,
      available INTEGER NOT NULL DEFAULT 1,
      sold_out INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL,
      image_url TEXT,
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
      deposit_reported_at TEXT,
      deposit_depositor_name TEXT,
      deposit_confirmed_at TEXT,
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
      vat_rate DOUBLE PRECISION NOT NULL,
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

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL,
      partner_id TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rate_limits (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      reset_at BIGINT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_created ON webhook_deliveries(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      last_error_at TEXT
    );
  `);

  if (getDbKind() === "sqlite") {
    const partnerColumns = await query("PRAGMA table_info(partners)");
    if (!partnerColumns.some((column) => column.name === "code")) {
      await exec("ALTER TABLE partners ADD COLUMN code TEXT");
    }
    const menuColumns = await query("PRAGMA table_info(menu_items)");
    if (!menuColumns.some((column) => column.name === "sold_out")) {
      await exec("ALTER TABLE menu_items ADD COLUMN sold_out INTEGER NOT NULL DEFAULT 0");
      await execute(
        `UPDATE menu_items
         SET sold_out = 1, available = 1, updated_at = ?
         WHERE available = 0 AND name != ?`,
        [nowIso(), "초코생딸기"],
      );
    }
    const menuColumnsAfterSoldOut = await query("PRAGMA table_info(menu_items)");
    if (!menuColumnsAfterSoldOut.some((column) => column.name === "image_url")) {
      await exec("ALTER TABLE menu_items ADD COLUMN image_url TEXT");
    }
    const orderColumns = await query("PRAGMA table_info(orders)");
    if (!orderColumns.some((column) => column.name === "deposit_reported_at")) {
      await exec("ALTER TABLE orders ADD COLUMN deposit_reported_at TEXT");
    }
    if (!orderColumns.some((column) => column.name === "deposit_depositor_name")) {
      await exec("ALTER TABLE orders ADD COLUMN deposit_depositor_name TEXT");
    }
    if (!orderColumns.some((column) => column.name === "deposit_confirmed_at")) {
      await exec("ALTER TABLE orders ADD COLUMN deposit_confirmed_at TEXT");
    }
  } else {
    await exec("ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS sold_out INTEGER NOT NULL DEFAULT 0");
    await exec("ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS image_url TEXT");
    await exec("ALTER TABLE orders ADD COLUMN IF NOT EXISTS deposit_reported_at TEXT");
    await exec("ALTER TABLE orders ADD COLUMN IF NOT EXISTS deposit_depositor_name TEXT");
    await exec("ALTER TABLE orders ADD COLUMN IF NOT EXISTS deposit_confirmed_at TEXT");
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

async function migrateMenuCategories() {
  const stamp = nowIso();
  for (const [from, to] of CATEGORY_RENAMES) {
    await execute("UPDATE menu_items SET category = ?, updated_at = ? WHERE category = ?", [to, stamp, from]);
    await execute("UPDATE order_items SET category = ? WHERE category = ?", [to, from]);
  }
}

const NUTELLA_TO_CHOCO_RENAMES: Array<[string, string]> = [
  ["딸기 누텔라", "초코생딸기"],
  ["딸기 누텔라 1호", "초코생딸기 1호"],
];

function blankImageUrl(value: unknown) {
  return value == null || String(value) === "";
}

async function menuItemReferenced(id: string) {
  return Boolean(await queryOne("SELECT 1 AS found FROM order_items WHERE menu_item_id = ? LIMIT 1", [id]));
}

async function fillDefaultCakePhoto(id: string, name: string, currentImage: unknown, stamp: string) {
  if (!blankImageUrl(currentImage)) return;
  const photo = defaultCakePhoto(name);
  if (!photo) return;
  await execute("UPDATE menu_items SET image_url = ?, updated_at = ? WHERE id = ?", [photo, stamp, id]);
}

async function renameNutellaRow(fromName: string, toName: string, stamp: string) {
  const from = await queryOne("SELECT * FROM menu_items WHERE name = ? ORDER BY available DESC, sort_order", [fromName]);
  const to = await queryOne("SELECT * FROM menu_items WHERE name = ? ORDER BY available DESC, sort_order", [toName]);

  if (from && to) {
    const fromImage = blankImageUrl(from.image_url) ? null : String(from.image_url);
    const toImage = blankImageUrl(to.image_url) ? null : String(to.image_url);
    const nextImage = toImage ?? fromImage ?? defaultCakePhoto(toName);
    const toReferenced = await menuItemReferenced(String(to.id));

    if (!toReferenced) {
      await execute("DELETE FROM menu_items WHERE id = ?", [String(to.id)]);
      await execute(
        `UPDATE menu_items
         SET name = ?, available = 1, image_url = ?, unit_price = ?, sold_out = ?, sort_order = ?, updated_at = ?
         WHERE id = ?`,
        [
          toName,
          fromImage ?? nextImage,
          Number(from.unit_price),
          Number(from.sold_out ?? 0),
          Number(from.sort_order),
          stamp,
          String(from.id),
        ],
      );
      return;
    }

    await execute(
      `UPDATE menu_items
       SET available = 1, image_url = ?, unit_price = ?, sold_out = ?, sort_order = ?, updated_at = ?
       WHERE id = ?`,
      [
        nextImage,
        Number(from.unit_price),
        Number(from.sold_out ?? 0),
        Number(from.sort_order),
        stamp,
        String(to.id),
      ],
    );
    if (await menuItemReferenced(String(from.id))) {
      await execute("UPDATE menu_items SET available = 0, updated_at = ? WHERE id = ?", [stamp, String(from.id)]);
      return;
    }
    await execute("DELETE FROM menu_items WHERE id = ?", [String(from.id)]);
    return;
  }

  if (from) {
    await execute("UPDATE menu_items SET name = ?, updated_at = ? WHERE id = ?", [toName, stamp, String(from.id)]);
    await fillDefaultCakePhoto(String(from.id), toName, from.image_url, stamp);
    return;
  }

  if (to) {
    await fillDefaultCakePhoto(String(to.id), toName, to.image_url, stamp);
  }
}

async function renameStrawberryNutellaToChoco() {
  if (await getSetting("rename_nutella_to_choco_v1")) return;
  const stamp = nowIso();
  for (const [fromName, toName] of NUTELLA_TO_CHOCO_RENAMES) {
    await renameNutellaRow(fromName, toName, stamp);
  }
  await setSetting("rename_nutella_to_choco_v1", "1");
}

async function ensureCatalogMenu() {
  const stamp = nowIso();
  for (const [index, item] of SEED_MENU.entries()) {
    const existing = await queryOne("SELECT id FROM menu_items WHERE name = ?", [item.name]);
    if (!existing) {
      await execute(
        `INSERT INTO menu_items
          (id, name, category, unit_price, unit, vat_rate, available, sold_out, sort_order, image_url, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?, ?)`,
        [
          randomId(),
          item.name,
          item.category,
          item.unitPrice,
          item.unit,
          item.vatRate,
          index + 1,
          defaultCakePhoto(item.name),
          stamp,
          stamp,
        ],
      );
      continue;
    }
    await execute("UPDATE menu_items SET sort_order = ?, category = ?, updated_at = ? WHERE id = ?", [
      index + 1,
      item.category,
      stamp,
      String(existing.id),
    ]);
  }
}

const DEFAULT_ORDER_CUTOFF = "15:00";
const LEGACY_ORDER_CUTOFFS = new Set(["18:00", "18", "18:00:00"]);

async function getSetting(key: string): Promise<string | null> {
  const row = await queryOne("SELECT value FROM settings WHERE key = ?", [key]);
  return row?.value == null ? null : String(row.value);
}

async function setSetting(key: string, value: string) {
  await execute(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, value],
  );
}

async function migrateOrderCutoff() {
  const current = await getSetting("order_cutoff");
  if (!current || LEGACY_ORDER_CUTOFFS.has(current)) {
    await setSetting("order_cutoff", DEFAULT_ORDER_CUTOFF);
  }
}

const DEPOSIT_SETTING_KEYS = [
  "deposit_bank_name",
  "deposit_account_number",
  "deposit_account_holder",
  "deposit_guide_note",
] as const;

async function ensureDepositSettings() {
  for (const key of DEPOSIT_SETTING_KEYS) {
    if ((await getSetting(key)) === null) {
      await setSetting(key, "");
    }
  }
}

async function seedIfNeeded() {
  if (!(await getSetting("session_secret"))) {
    await setSetting("session_secret", randomSecret());
  }
  if (!(await getSetting("admin_pin_hash"))) {
    const hashed = hashSecret(DEFAULT_ADMIN_PIN);
    await setSetting("admin_pin_salt", hashed.salt);
    await setSetting("admin_pin_hash", hashed.hash);
  }

  const menuCount = await queryOne("SELECT COUNT(*) AS count FROM menu_items");
  if (Number(menuCount?.count ?? 0) === 0) {
    const stamp = nowIso();
    for (const [index, item] of SEED_MENU.entries()) {
      await execute(
        `INSERT INTO menu_items
          (id, name, category, unit_price, unit, vat_rate, available, sold_out, sort_order, image_url, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?, ?)`,
        [
          randomId(),
          item.name,
          item.category,
          item.unitPrice,
          item.unit,
          item.vatRate,
          index + 1,
          defaultCakePhoto(item.name),
          stamp,
          stamp,
        ],
      );
    }
  }

  const partnerCount = await queryOne("SELECT COUNT(*) AS count FROM partners");
  if (Number(partnerCount?.count ?? 0) === 0) {
    const stamp = nowIso();
    for (const partner of SEED_PARTNERS) {
      const hashed = hashSecret(partner.code);
      await execute(
        `INSERT INTO partners (id, name, code, code_salt, code_hash, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
        [randomId(), partner.name, partner.code, hashed.salt, hashed.hash, stamp, stamp],
      );
    }
  }

  await backfillPartnerCodes();
}

async function backfillPartnerCodes() {
  const rows = await query("SELECT id, name, code, code_salt, code_hash FROM partners");
  for (const row of rows) {
    if (row.code) continue;
    const seed = SEED_PARTNERS.find((partner) => partner.name === row.name);
    if (!seed) continue;
    if (verifySecret(seed.code, String(row.code_salt), String(row.code_hash))) {
      await execute("UPDATE partners SET code = ? WHERE id = ?", [seed.code, String(row.id)]);
    }
  }
}

async function applyDefaultCakePhotos() {
  if (await getSetting("default_cake_photos_v2")) return;
  const stamp = nowIso();
  const rows = await query("SELECT id, name, image_url FROM menu_items");
  for (const row of rows) {
    const current = row.image_url == null ? "" : String(row.image_url);
    if (current) continue;
    const photo = defaultCakePhoto(String(row.name));
    if (!photo) continue;
    await execute("UPDATE menu_items SET image_url = ?, updated_at = ? WHERE id = ?", [photo, stamp, String(row.id)]);
  }
  await setSetting("default_cake_photos_v2", "1");
}

async function applyDefaultCakePhotosV3() {
  if (await getSetting("default_cake_photos_v3")) return;
  const stamp = nowIso();
  const rows = await query("SELECT id, name, image_url FROM menu_items");
  for (const row of rows) {
    const current = row.image_url == null ? "" : String(row.image_url);
    if (current) continue;
    const photo = defaultCakePhoto(String(row.name));
    if (!photo) continue;
    await execute("UPDATE menu_items SET image_url = ?, updated_at = ? WHERE id = ?", [photo, stamp, String(row.id)]);
  }
  await setSetting("default_cake_photos_v3", "1");
}

async function applyDefaultCakePhotosV4() {
  if (await getSetting("default_cake_photos_v4")) return;
  const stamp = nowIso();
  const rows = await query("SELECT id, name, image_url FROM menu_items");
  for (const row of rows) {
    const current = row.image_url == null ? "" : String(row.image_url);
    if (current) continue;
    const photo = defaultCakePhoto(String(row.name));
    if (!photo) continue;
    await execute("UPDATE menu_items SET image_url = ?, updated_at = ? WHERE id = ?", [photo, stamp, String(row.id)]);
  }
  await setSetting("default_cake_photos_v4", "1");
}

async function initializeDatabase() {
  await migrate();
  await seedIfNeeded();
  await migrateMenuCategories();
  await renameStrawberryNutellaToChoco();
  await ensureCatalogMenu();
  await applyDefaultCakePhotos();
  await applyDefaultCakePhotosV3();
  await applyDefaultCakePhotosV4();
  await migrateOrderCutoff();
  await ensureDepositSettings();
}

setSqlInitializer(initializeDatabase);

export async function ensureDb() {
  await ensureSqlReady();
}

export function currentDbKind() {
  return getDbKind();
}

export async function getOrderCutoff(): Promise<string> {
  await ensureDb();
  await migrateOrderCutoff();
  return (await getSetting("order_cutoff")) ?? DEFAULT_ORDER_CUTOFF;
}

export async function getSessionSecret(): Promise<string> {
  await ensureDb();
  const secret = await getSetting("session_secret");
  if (!secret) throw new Error("세션 비밀값이 없습니다.");
  return secret;
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createDbSession(role: SessionRole, partnerId?: string) {
  await ensureDb();
  const token = randomSecret();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString();
  await execute(
    `INSERT INTO sessions (id, token_hash, role, partner_id, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [randomId(), hashToken(token), role, partnerId ?? null, expiresAt, nowIso()],
  );
  return { token, expiresAt };
}

export async function readDbSession(token: string): Promise<SessionPayload | null> {
  await ensureDb();
  const row = await queryOne("SELECT role, partner_id, expires_at FROM sessions WHERE token_hash = ?", [hashToken(token)]);
  if (!row) return null;
  const exp = Date.parse(String(row.expires_at));
  if (!Number.isFinite(exp) || exp < Date.now()) {
    await execute("DELETE FROM sessions WHERE token_hash = ?", [hashToken(token)]);
    return null;
  }
  const role = String(row.role);
  if (role !== "partner" && role !== "admin") return null;
  return {
    role,
    partnerId: row.partner_id ? String(row.partner_id) : undefined,
    exp,
  };
}

export async function deleteDbSession(token: string) {
  await ensureDb();
  await execute("DELETE FROM sessions WHERE token_hash = ?", [hashToken(token)]);
}

export async function consumeRateLimit(key: string, limit: number, windowMs: number) {
  await ensureDb();
  const now = Date.now();
  return withTransaction(async (tx) => {
    const rows = await tx.query("SELECT count, reset_at FROM rate_limits WHERE key = ?", [key]);
    const current = rows[0];
    if (!current || Number(current.reset_at) <= now) {
      await tx.query(
        `INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)
         ON CONFLICT(key) DO UPDATE SET count = 1, reset_at = excluded.reset_at`,
        [key, now + windowMs],
      );
      return { ok: true, remaining: limit - 1, retryAfterSec: Math.ceil(windowMs / 1000) };
    }
    if (Number(current.count) >= limit) {
      return {
        ok: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((Number(current.reset_at) - now) / 1000)),
      };
    }
    await tx.query("UPDATE rate_limits SET count = count + 1 WHERE key = ?", [key]);
    return {
      ok: true,
      remaining: limit - Number(current.count) - 1,
      retryAfterSec: Math.max(1, Math.ceil((Number(current.reset_at) - now) / 1000)),
    };
  });
}

export async function getAdminPinRecord(): Promise<{ salt: string; hash: string }> {
  await ensureDb();
  const salt = await getSetting("admin_pin_salt");
  const hash = await getSetting("admin_pin_hash");
  if (!salt || !hash) throw new Error("관리자 PIN이 설정되지 않았습니다.");
  return { salt, hash };
}

export async function updateAdminPin(pin: string) {
  await ensureDb();
  const hashed = hashSecret(pin);
  await setSetting("admin_pin_salt", hashed.salt);
  await setSetting("admin_pin_hash", hashed.hash);
}

export async function listPublicPartners(): Promise<PublicPartner[]> {
  await ensureDb();
  const rows = await query("SELECT id, name FROM partners WHERE active = 1 ORDER BY LOWER(name)");
  return rows.map((row) => ({ id: String(row.id), name: String(row.name) }));
}

export async function listPartners(): Promise<PartnerRecord[]> {
  await ensureDb();
  const rows = await query("SELECT id, name, code, active, created_at, updated_at FROM partners ORDER BY LOWER(name)");
  return rows.map(asPartner);
}

export async function getPartnerAuth(partnerId: string) {
  await ensureDb();
  return queryOne("SELECT id, name, code_salt, code_hash, active FROM partners WHERE id = ?", [partnerId]) as Promise<
    { id: string; name: string; code_salt: string; code_hash: string; active: number } | undefined
  >;
}

export async function findPartnerByCode(code: string, verify: (salt: string, hash: string) => boolean) {
  await ensureDb();
  const rows = await query("SELECT id, name, code_salt, code_hash, active FROM partners WHERE active = 1");
  const match = rows.find((row) => verify(String(row.code_salt), String(row.code_hash)));
  if (!match) return null;
  return {
    id: String(match.id),
    name: String(match.name),
    code_salt: String(match.code_salt),
    code_hash: String(match.code_hash),
    active: Number(match.active),
  };
}

export async function getPartner(partnerId: string): Promise<PartnerRecord | null> {
  await ensureDb();
  const row = await queryOne("SELECT id, name, code, active, created_at, updated_at FROM partners WHERE id = ?", [partnerId]);
  return row ? asPartner(row) : null;
}

export async function findActivePartnerConflict(
  name: string,
  code: string,
  excludeId?: string,
): Promise<"name" | "code" | null> {
  await ensureDb();
  const trimmedName = name.trim();
  const rows = await query("SELECT id, name, code FROM partners WHERE active = 1");
  for (const row of rows) {
    if (excludeId && String(row.id) === excludeId) continue;
    if (String(row.name).trim() === trimmedName) return "name";
    if (row.code != null && String(row.code) === code) return "code";
  }
  return null;
}

export async function createPartner(name: string, code: string): Promise<PartnerRecord> {
  await ensureDb();
  const trimmedName = name.trim();
  const hashed = hashSecret(code);
  const id = randomId();
  const stamp = nowIso();
  await execute(
    `INSERT INTO partners (id, name, code, code_salt, code_hash, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
    [id, trimmedName, code, hashed.salt, hashed.hash, stamp, stamp],
  );
  return (await getPartner(id))!;
}

export async function deletePartner(
  id: string,
): Promise<{ status: "missing" } | { status: "deleted" } | { status: "deactivated"; partner: PartnerRecord }> {
  const current = await getPartner(id);
  if (!current) return { status: "missing" };

  const order = await queryOne("SELECT id FROM orders WHERE partner_id = ? LIMIT 1", [id]);
  if (order) {
    await withTransaction(async (tx) => {
      await tx.query("DELETE FROM sessions WHERE partner_id = ?", [id]);
      await tx.query("UPDATE partners SET active = 0, updated_at = ? WHERE id = ?", [nowIso(), id]);
    });
    const partner = await getPartner(id);
    return { status: "deactivated", partner: partner! };
  }

  await withTransaction(async (tx) => {
    await tx.query("DELETE FROM sessions WHERE partner_id = ?", [id]);
    await tx.query("DELETE FROM partners WHERE id = ?", [id]);
  });
  return { status: "deleted" };
}

export async function updatePartner(
  id: string,
  patch: { name?: string; code?: string; active?: boolean },
): Promise<PartnerRecord | null> {
  const current = await getPartner(id);
  if (!current) return null;
  const stamp = nowIso();
  if (patch.code) {
    const hashed = hashSecret(patch.code);
    await execute(
      `UPDATE partners
       SET name = ?, code = ?, code_salt = ?, code_hash = ?, active = ?, updated_at = ?
       WHERE id = ?`,
      [
        patch.name ?? current.name,
        patch.code,
        hashed.salt,
        hashed.hash,
        patch.active === undefined ? (current.active ? 1 : 0) : patch.active ? 1 : 0,
        stamp,
        id,
      ],
    );
  } else {
    await execute("UPDATE partners SET name = ?, active = ?, updated_at = ? WHERE id = ?", [
      patch.name ?? current.name,
      patch.active === undefined ? (current.active ? 1 : 0) : patch.active ? 1 : 0,
      stamp,
      id,
    ]);
  }
  return getPartner(id);
}

export async function listMenu(includeHidden = false): Promise<MenuItem[]> {
  await ensureDb();
  const sql = includeHidden
    ? "SELECT * FROM menu_items ORDER BY sort_order, name"
    : "SELECT * FROM menu_items WHERE available = 1 ORDER BY sort_order, name";
  return (await query(sql)).map(asMenuItem);
}

export async function getMenuItem(id: string): Promise<MenuItem | null> {
  await ensureDb();
  const row = await queryOne("SELECT * FROM menu_items WHERE id = ?", [id]);
  return row ? asMenuItem(row) : null;
}

export async function createMenuItem(input: {
  name: string;
  category: string;
  unitPrice: number;
  unit: MenuUnit;
  vatRate: number;
  available: boolean;
  isSoldOut?: boolean;
  imageUrl?: string | null;
}): Promise<MenuItem> {
  await ensureDb();
  const id = randomId();
  const stamp = nowIso();
  const maxSort = await queryOne("SELECT COALESCE(MAX(sort_order), 0) AS max FROM menu_items");
  const image = normalizeMenuImageUrl(input.imageUrl ?? defaultCakePhoto(input.name));
  await execute(
    `INSERT INTO menu_items
      (id, name, category, unit_price, unit, vat_rate, available, sold_out, sort_order, image_url, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.name,
      input.category,
      input.unitPrice,
      input.unit,
      input.vatRate,
      input.available ? 1 : 0,
      input.isSoldOut ? 1 : 0,
      Number(maxSort?.max ?? 0) + 1,
      image.ok ? image.value : defaultCakePhoto(input.name),
      stamp,
      stamp,
    ],
  );
  return (await getMenuItem(id))!;
}

export async function updateMenuItem(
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
    imageUrl: string | null;
  }>,
): Promise<MenuItem | null> {
  const current = await getMenuItem(id);
  if (!current) return null;
  let nextImage = current.imageUrl;
  if (patch.imageUrl !== undefined) {
    const parsed = normalizeMenuImageUrl(patch.imageUrl);
    if (!parsed.ok) throw new Error(parsed.message);
    nextImage = parsed.value;
  }
  await execute(
    `UPDATE menu_items
     SET name = ?, category = ?, unit_price = ?, unit = ?, vat_rate = ?, available = ?, sold_out = ?, sort_order = ?, image_url = ?, updated_at = ?
     WHERE id = ?`,
    [
      patch.name ?? current.name,
      patch.category ?? current.category,
      patch.unitPrice ?? current.unitPrice,
      patch.unit ?? current.unit,
      patch.vatRate ?? current.vatRate,
      (patch.available ?? current.available) ? 1 : 0,
      (patch.isSoldOut ?? current.isSoldOut) ? 1 : 0,
      patch.sortOrder ?? current.sortOrder,
      nextImage,
      nowIso(),
      id,
    ],
  );
  return getMenuItem(id);
}

async function loadOrderItems(orderId: string): Promise<OrderLine[]> {
  const rows = await query("SELECT * FROM order_items WHERE order_id = ? ORDER BY name", [orderId]);
  return rows.map((row) => ({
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

async function asOrder(row: SqlRow): Promise<OrderRecord> {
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
    depositReportedAt: row.deposit_reported_at == null || row.deposit_reported_at === "" ? null : String(row.deposit_reported_at),
    depositDepositorName:
      row.deposit_depositor_name == null || row.deposit_depositor_name === "" ? null : String(row.deposit_depositor_name),
    depositConfirmedAt:
      row.deposit_confirmed_at == null || row.deposit_confirmed_at === "" ? null : String(row.deposit_confirmed_at),
    items: await loadOrderItems(String(row.id)),
  };
}

const ORDER_SELECT = `
  SELECT orders.*, partners.name AS partner_name
  FROM orders
  JOIN partners ON partners.id = orders.partner_id
`;

export async function getOrder(id: string): Promise<OrderRecord | null> {
  await ensureDb();
  const row = await queryOne(`${ORDER_SELECT} WHERE orders.id = ?`, [id]);
  return row ? asOrder(row) : null;
}

export async function listPartnerOrders(partnerId: string): Promise<OrderRecord[]> {
  await ensureDb();
  const rows = await query(`${ORDER_SELECT} WHERE orders.partner_id = ? ORDER BY orders.delivery_date DESC, orders.created_at DESC`, [
    partnerId,
  ]);
  return Promise.all(rows.map(asOrder));
}

export async function findOpenOrder(partnerId: string, deliveryDate: string): Promise<OrderRecord | null> {
  await ensureDb();
  const placeholders = OPEN_ORDER_STATUSES.map(() => "?").join(", ");
  const row = await queryOne(
    `${ORDER_SELECT}
     WHERE orders.partner_id = ? AND orders.delivery_date = ? AND orders.status IN (${placeholders})
     ORDER BY orders.created_at DESC LIMIT 1`,
    [partnerId, deliveryDate, ...OPEN_ORDER_STATUSES],
  );
  return row ? asOrder(row) : null;
}

export async function insertOrder(input: {
  partnerId: string;
  deliveryDate: string;
  note: string;
  cakePans: number;
  cookieCount: number;
  supplyAmount: number;
  vatAmount: number;
  grandTotal: number;
  items: OrderLine[];
  depositDepositorName?: string | null;
}): Promise<OrderRecord> {
  await ensureDb();
  const id = randomId();
  const stamp = nowIso();
  await withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO orders
        (id, partner_id, delivery_date, status, note, cake_pans, cookie_count, supply_amount, vat_amount, grand_total, deposit_depositor_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.partnerId,
        input.deliveryDate,
        STATUS_AWAITING_DEPOSIT,
        input.note,
        input.cakePans,
        input.cookieCount,
        input.supplyAmount,
        input.vatAmount,
        input.grandTotal,
        input.depositDepositorName ?? null,
        stamp,
        stamp,
      ],
    );
    for (const item of input.items) {
      await tx.query(
        `INSERT INTO order_items
          (id, order_id, menu_item_id, name, category, unit_price, unit, vat_rate, quantity, supply_amount, vat_amount, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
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
        ],
      );
    }
  });
  return (await getOrder(id))!;
}

export async function replaceOrder(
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
    depositDepositorName?: string | null;
  },
): Promise<OrderRecord> {
  await ensureDb();
  const stamp = nowIso();
  await withTransaction(async (tx) => {
    await tx.query(
      `UPDATE orders
       SET delivery_date = ?, note = ?, cake_pans = ?, cookie_count = ?, supply_amount = ?, vat_amount = ?, grand_total = ?,
           deposit_depositor_name = COALESCE(?, deposit_depositor_name),
           deposit_reported_at = CASE WHEN status = ? THEN NULL ELSE deposit_reported_at END,
           updated_at = ?
       WHERE id = ?`,
      [
        input.deliveryDate,
        input.note,
        input.cakePans,
        input.cookieCount,
        input.supplyAmount,
        input.vatAmount,
        input.grandTotal,
        input.depositDepositorName ?? null,
        STATUS_AWAITING_DEPOSIT,
        stamp,
        orderId,
      ],
    );
    await tx.query("DELETE FROM order_items WHERE order_id = ?", [orderId]);
    for (const item of input.items) {
      await tx.query(
        `INSERT INTO order_items
          (id, order_id, menu_item_id, name, category, unit_price, unit, vat_rate, quantity, supply_amount, vat_amount, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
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
        ],
      );
    }
  });
  return (await getOrder(orderId))!;
}

export async function deleteCanceledOrder(
  id: string,
  partnerId?: string,
): Promise<"deleted" | "missing" | "not_canceled"> {
  await ensureDb();
  const row = await queryOne("SELECT id, partner_id, status FROM orders WHERE id = ?", [id]);
  if (!row) return "missing";
  if (partnerId && String(row.partner_id) !== partnerId) return "missing";
  if (String(row.status) !== "취소") return "not_canceled";

  await withTransaction(async (tx) => {
    await tx.query("DELETE FROM order_items WHERE order_id = ?", [id]);
    if (partnerId) {
      await tx.query("DELETE FROM orders WHERE id = ? AND partner_id = ? AND status = '취소'", [id, partnerId]);
    } else {
      await tx.query("DELETE FROM orders WHERE id = ? AND status = '취소'", [id]);
    }
  });
  return "deleted";
}

export async function updateOrderStatus(orderId: string, status: OrderStatus): Promise<OrderRecord | null> {
  const current = await getOrder(orderId);
  if (!current) return null;
  await execute("UPDATE orders SET status = ?, updated_at = ? WHERE id = ?", [status, nowIso(), orderId]);
  return getOrder(orderId);
}

export async function cancelPartnerOrder(
  orderId: string,
  partnerId: string,
): Promise<{ ok: true; order: OrderRecord } | { ok: false; reason: "missing" | "conflict" }> {
  await ensureDb();
  const placeholders = PARTNER_CANCELABLE_STATUSES.map(() => "?").join(", ");
  const rows = await query(
    `UPDATE orders
     SET status = ?, updated_at = ?
     WHERE id = ? AND partner_id = ? AND status IN (${placeholders})
     RETURNING id`,
    [STATUS_CANCELED, nowIso(), orderId, partnerId, ...PARTNER_CANCELABLE_STATUSES],
  );
  if (rows.length === 0) {
    const current = await getOrder(orderId);
    if (!current || current.partnerId !== partnerId) return { ok: false, reason: "missing" };
    return { ok: false, reason: "conflict" };
  }
  return { ok: true, order: (await getOrder(orderId))! };
}

export async function reportOrderDeposit(input: {
  orderId: string;
  partnerId: string;
  depositorName?: string;
}): Promise<
  | { ok: true; order: OrderRecord; alreadyReported: boolean }
  | { ok: false; reason: "missing" | "conflict" }
> {
  await ensureDb();
  const current = await getOrder(input.orderId);
  if (!current || current.partnerId !== input.partnerId) return { ok: false, reason: "missing" };
  if (current.status !== STATUS_AWAITING_DEPOSIT) return { ok: false, reason: "conflict" };

  const stamp = nowIso();
  const alreadyReported = Boolean(current.depositReportedAt);
  const nextName = input.depositorName ?? current.depositDepositorName;
  const rows = await query(
    `UPDATE orders
     SET deposit_reported_at = COALESCE(deposit_reported_at, ?),
         deposit_depositor_name = ?,
         updated_at = ?
     WHERE id = ? AND partner_id = ? AND status = ?
     RETURNING id`,
    [stamp, nextName, stamp, input.orderId, input.partnerId, STATUS_AWAITING_DEPOSIT],
  );
  if (rows.length === 0) return { ok: false, reason: "conflict" };
  return { ok: true, order: (await getOrder(input.orderId))!, alreadyReported };
}

export async function confirmOrderDeposit(
  orderId: string,
): Promise<{ ok: true; order: OrderRecord } | { ok: false; reason: "missing" | "conflict" }> {
  await ensureDb();
  const stamp = nowIso();
  const rows = await query(
    `UPDATE orders
     SET status = ?, deposit_confirmed_at = ?, updated_at = ?
     WHERE id = ? AND status = ?
     RETURNING id`,
    [STATUS_CONFIRMED, stamp, stamp, orderId, STATUS_AWAITING_DEPOSIT],
  );
  if (rows.length === 0) {
    const current = await getOrder(orderId);
    if (!current) return { ok: false, reason: "missing" };
    return { ok: false, reason: "conflict" };
  }
  return { ok: true, order: (await getOrder(orderId))! };
}

export async function getDepositSettings(): Promise<DepositSettings> {
  await ensureDb();
  await ensureDepositSettings();
  return {
    bankName: (await getSetting("deposit_bank_name")) ?? "",
    accountNumber: (await getSetting("deposit_account_number")) ?? "",
    accountHolder: (await getSetting("deposit_account_holder")) ?? "",
    guideNote: (await getSetting("deposit_guide_note")) ?? "",
  };
}

export async function saveDepositSettings(input: DepositSettings): Promise<DepositSettings> {
  await ensureDb();
  await setSetting("deposit_bank_name", input.bankName);
  await setSetting("deposit_account_number", input.accountNumber);
  await setSetting("deposit_account_holder", input.accountHolder);
  await setSetting("deposit_guide_note", input.guideNote);
  return getDepositSettings();
}

export async function getDailySummary(date: string): Promise<DailySummary> {
  await ensureDb();
  const rows = await query(`${ORDER_SELECT} WHERE orders.delivery_date = ? ORDER BY partners.name, orders.created_at`, [date]);
  const orders = await Promise.all(rows.map(asOrder));
  const active = orders.filter((order) => isConfirmedLedgerStatus(order.status));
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

export async function getMonthlySettlement(month: string): Promise<MonthlySettlement> {
  await ensureDb();
  const start = `${month}-01`;
  const end = `${month}-31`;
  const rows = await query(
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
     WHERE orders.delivery_date >= ? AND orders.delivery_date <= ? AND orders.status IN (?, ?, ?)
     GROUP BY partners.id, partners.name
     ORDER BY LOWER(partners.name)`,
    [start, end, ...CONFIRMED_LEDGER_STATUSES],
  );

  const itemRows = await query(
    `SELECT
       orders.partner_id AS partner_id,
       order_items.menu_item_id AS menu_item_id,
       order_items.name AS name,
       order_items.category AS category,
       order_items.unit AS unit,
       SUM(order_items.quantity) AS quantity,
       SUM(order_items.line_total) AS line_total
     FROM order_items
     JOIN orders ON orders.id = order_items.order_id
     WHERE orders.delivery_date >= ? AND orders.delivery_date <= ? AND orders.status IN (?, ?, ?)
     GROUP BY orders.partner_id, order_items.menu_item_id, order_items.name, order_items.category, order_items.unit`,
    [start, end, ...CONFIRMED_LEDGER_STATUSES],
  );

  const itemsByPartner = new Map<string, SettlementItemRow[]>();
  const itemTotalMap = new Map<string, SettlementItemRow>();
  for (const row of itemRows) {
    const item: SettlementItemRow = {
      menuItemId: String(row.menu_item_id),
      name: String(row.name),
      category: String(row.category),
      unit: row.unit as MenuUnit,
      quantity: Number(row.quantity),
      lineTotal: Number(row.line_total),
    };
    const partnerId = String(row.partner_id);
    const partnerItems = itemsByPartner.get(partnerId) ?? [];
    partnerItems.push(item);
    itemsByPartner.set(partnerId, partnerItems);

    const total = itemTotalMap.get(item.menuItemId) ?? { ...item, quantity: 0, lineTotal: 0 };
    total.quantity += item.quantity;
    total.lineTotal += item.lineTotal;
    itemTotalMap.set(item.menuItemId, total);
  }

  const mapped: SettlementRow[] = rows.map((row) => ({
    partnerId: String(row.partner_id),
    partnerName: String(row.partner_name),
    orderCount: Number(row.order_count),
    cakePans: Number(row.cake_pans),
    cookieCount: Number(row.cookie_count),
    supplyAmount: Number(row.supply_amount),
    vatAmount: Number(row.vat_amount),
    grandTotal: Number(row.grand_total),
    items: sortOrderItems(itemsByPartner.get(String(row.partner_id)) ?? []),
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
    { orderCount: 0, cakePans: 0, cookieCount: 0, supplyAmount: 0, vatAmount: 0, grandTotal: 0 },
  );

  return { month, rows: mapped, totals, itemTotals: sortOrderItems([...itemTotalMap.values()]) };
}

export async function listSettlementDetails(month: string) {
  await ensureDb();
  const start = `${month}-01`;
  const end = `${month}-31`;
  return query(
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
     WHERE orders.delivery_date >= ? AND orders.delivery_date <= ? AND orders.status IN (?, ?, ?)
     ORDER BY orders.delivery_date, partners.name, order_items.name`,
    [start, end, ...CONFIRMED_LEDGER_STATUSES],
  );
}

function asNotification(row: SqlRow): NotificationRecord {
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

export async function insertNotification(input: {
  event: OrderNotifyEvent;
  orderId: string;
  partnerName: string;
  deliveryDate: string;
  itemSummary: string;
  grandTotal: number;
  text: string;
  payload: string;
}): Promise<NotificationRecord> {
  await ensureDb();
  const id = randomId();
  const stamp = nowIso();
  await execute(
    `INSERT INTO notifications
      (id, event, order_id, partner_name, delivery_date, item_summary, grand_total, text, payload, read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    [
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
    ],
  );
  return (await getNotification(id))!;
}

export async function getNotification(id: string): Promise<NotificationRecord | null> {
  await ensureDb();
  const row = await queryOne("SELECT * FROM notifications WHERE id = ?", [id]);
  return row ? asNotification(row) : null;
}

export async function listNotifications(limit = 30): Promise<NotificationRecord[]> {
  await ensureDb();
  return (await query("SELECT * FROM notifications ORDER BY created_at DESC LIMIT ?", [limit])).map(asNotification);
}

export async function countUnreadNotifications(): Promise<number> {
  await ensureDb();
  const row = await queryOne("SELECT COUNT(*) AS count FROM notifications WHERE read = 0");
  return Number(row?.count ?? 0);
}

export async function markNotificationRead(id: string): Promise<NotificationRecord | null> {
  await ensureDb();
  await execute("UPDATE notifications SET read = 1 WHERE id = ?", [id]);
  return getNotification(id);
}

export async function markAllNotificationsRead() {
  await ensureDb();
  await execute("UPDATE notifications SET read = 1 WHERE read = 0");
}

async function settingFlag(key: string, fallback: boolean) {
  const value = await getSetting(key);
  if (value === null) return fallback;
  return value === "1";
}

export async function getNotificationSettings(): Promise<NotificationSettings> {
  await ensureDb();
  return {
    webhookUrl: (await getSetting("webhook_url")) ?? "",
    webhookSecretSet: Boolean(await getSetting("webhook_secret")),
    onCreated: await settingFlag("webhook_on_created", true),
    onUpdated: await settingFlag("webhook_on_updated", true),
    onCanceled: await settingFlag("webhook_on_canceled", true),
  };
}

export async function getWebhookSecret(): Promise<string> {
  await ensureDb();
  return (await getSetting("webhook_secret")) ?? "";
}

export async function saveNotificationSettings(input: {
  webhookUrl: string;
  webhookSecret?: string;
  clearSecret?: boolean;
  onCreated: boolean;
  onUpdated: boolean;
  onCanceled: boolean;
}) {
  await ensureDb();
  await setSetting("webhook_url", input.webhookUrl);
  if (input.clearSecret) await setSetting("webhook_secret", "");
  else if (typeof input.webhookSecret === "string" && input.webhookSecret.length > 0) {
    await setSetting("webhook_secret", input.webhookSecret);
  }
  await setSetting("webhook_on_created", input.onCreated ? "1" : "0");
  await setSetting("webhook_on_updated", input.onUpdated ? "1" : "0");
  await setSetting("webhook_on_canceled", input.onCanceled ? "1" : "0");
}

export async function insertWebhookDelivery(input: {
  event: string;
  url: string;
  httpStatus: number | null;
  success: boolean;
  error: string;
}): Promise<WebhookDeliveryLog> {
  await ensureDb();
  const id = randomId();
  const stamp = nowIso();
  await execute(
    `INSERT INTO webhook_deliveries (id, event, url, http_status, success, error, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, input.event, input.url, input.httpStatus, input.success ? 1 : 0, input.error, stamp],
  );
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

export async function listWebhookDeliveries(limit = 10): Promise<WebhookDeliveryLog[]> {
  await ensureDb();
  const rows = await query("SELECT * FROM webhook_deliveries ORDER BY created_at DESC LIMIT ?", [limit]);
  return rows.map((row) => ({
    id: String(row.id),
    event: String(row.event),
    url: String(row.url),
    httpStatus: row.http_status === null ? null : Number(row.http_status),
    success: Number(row.success) === 1,
    error: String(row.error ?? ""),
    createdAt: String(row.created_at),
  }));
}

export type PushSubscriptionRecord = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  lastErrorAt: string | null;
};

function asPushSubscription(row: SqlRow): PushSubscriptionRecord {
  return {
    id: String(row.id),
    endpoint: String(row.endpoint),
    p256dh: String(row.p256dh),
    auth: String(row.auth),
    userAgent: String(row.user_agent ?? ""),
    createdAt: String(row.created_at),
    lastSeenAt: String(row.last_seen_at),
    lastErrorAt: row.last_error_at == null || row.last_error_at === "" ? null : String(row.last_error_at),
  };
}

export async function listPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
  await ensureDb();
  return (await query("SELECT * FROM push_subscriptions ORDER BY created_at DESC")).map(asPushSubscription);
}

export async function countPushSubscriptions(): Promise<number> {
  await ensureDb();
  const row = await queryOne("SELECT COUNT(*) AS count FROM push_subscriptions");
  return Number(row?.count ?? 0);
}

export async function upsertPushSubscription(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string;
}): Promise<PushSubscriptionRecord> {
  await ensureDb();
  const stamp = nowIso();
  const existing = await queryOne("SELECT id, created_at FROM push_subscriptions WHERE endpoint = ?", [input.endpoint]);
  if (existing) {
    await execute(
      `UPDATE push_subscriptions
       SET p256dh = ?, auth = ?, user_agent = ?, last_seen_at = ?, last_error_at = NULL
       WHERE endpoint = ?`,
      [input.p256dh, input.auth, input.userAgent, stamp, input.endpoint],
    );
  } else {
    await execute(
      `INSERT INTO push_subscriptions
        (id, endpoint, p256dh, auth, user_agent, created_at, last_seen_at, last_error_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
      [randomId(), input.endpoint, input.p256dh, input.auth, input.userAgent, stamp, stamp],
    );
  }
  const row = await queryOne("SELECT * FROM push_subscriptions WHERE endpoint = ?", [input.endpoint]);
  return asPushSubscription(row!);
}

export async function deletePushSubscription(endpoint: string): Promise<boolean> {
  await ensureDb();
  const existing = await queryOne("SELECT id FROM push_subscriptions WHERE endpoint = ?", [endpoint]);
  if (!existing) return false;
  await execute("DELETE FROM push_subscriptions WHERE endpoint = ?", [endpoint]);
  return true;
}

export async function markPushSubscriptionSeen(endpoint: string) {
  await ensureDb();
  await execute("UPDATE push_subscriptions SET last_seen_at = ?, last_error_at = NULL WHERE endpoint = ?", [
    nowIso(),
    endpoint,
  ]);
}

export async function markPushSubscriptionError(endpoint: string) {
  await ensureDb();
  await execute("UPDATE push_subscriptions SET last_error_at = ? WHERE endpoint = ?", [nowIso(), endpoint]);
}
