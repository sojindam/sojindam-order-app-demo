import "server-only";
import { accessSync, constants, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import pg from "pg";

export type SqlValue = string | number | null;
export type SqlRow = Record<string, SqlValue>;
export type DbKind = "postgres" | "sqlite";

type Queryable = {
  query: (sql: string, params?: SqlValue[]) => Promise<SqlRow[]>;
  exec: (sql: string) => Promise<void>;
};

const globalForSql = globalThis as unknown as {
  sojindamSql?: {
    kind: DbKind;
    ready?: Promise<void>;
    sqlite?: DatabaseSync;
    pool?: pg.Pool;
    sqliteQueue?: Promise<unknown>;
  };
};

function state() {
  if (!globalForSql.sojindamSql) {
    globalForSql.sojindamSql = { kind: process.env.DATABASE_URL ? "postgres" : "sqlite" };
  }
  return globalForSql.sojindamSql;
}

export function getDbKind(): DbKind {
  return process.env.DATABASE_URL ? "postgres" : "sqlite";
}

function ensureWritableDir(dir: string) {
  mkdirSync(dir, { recursive: true });
  accessSync(dir, constants.W_OK);
}

function sqlitePath() {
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

function toPgPlaceholders(sql: string) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function normalizeRow(row: Record<string, unknown>): SqlRow {
  const next: SqlRow = {};
  for (const [key, value] of Object.entries(row)) {
    if (value instanceof Date) next[key] = value.toISOString();
    else if (typeof value === "bigint") next[key] = Number(value);
    else if (typeof value === "boolean") next[key] = value ? 1 : 0;
    else next[key] = (value ?? null) as SqlValue;
  }
  return next;
}

function neonPoolConfig(connectionString: string): pg.PoolConfig {
  const parsed = new URL(connectionString);
  parsed.searchParams.delete("channel_binding");
  const sslMode = parsed.searchParams.get("sslmode");
  const needsSsl = sslMode !== "disable";
  return {
    connectionString: parsed.toString(),
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  };
}

function getSqlite() {
  const current = state();
  if (!current.sqlite) {
    const file = sqlitePath();
    mkdirSync(path.dirname(file), { recursive: true });
    const db = new DatabaseSync(file);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec("PRAGMA busy_timeout = 5000;");
    current.sqlite = db;
  }
  return current.sqlite;
}

function getPool() {
  const current = state();
  if (!current.pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL이 없습니다.");
    current.pool = new pg.Pool(neonPoolConfig(url));
  }
  return current.pool;
}

async function withSqliteLock<T>(fn: () => T | Promise<T>): Promise<T> {
  const current = state();
  const previous = current.sqliteQueue ?? Promise.resolve();
  let release: () => void = () => undefined;
  current.sqliteQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await fn();
  } finally {
    release();
  }
}

function sqliteQueryable(db: DatabaseSync): Queryable {
  return {
    async query(sql, params = []) {
      const statement = db.prepare(sql);
      if (/^\s*(select|pragma|with)\b/i.test(sql) || /\breturning\b/i.test(sql)) {
        const rows = statement.all(...params) as Array<Record<string, unknown>>;
        return rows.map(normalizeRow);
      }
      statement.run(...params);
      return [];
    },
    async exec(sql) {
      db.exec(sql);
    },
  };
}

function pgQueryable(client: pg.Pool | pg.PoolClient): Queryable {
  return {
    async query(sql, params = []) {
      const result = await client.query(toPgPlaceholders(sql), params);
      return result.rows.map((row) => normalizeRow(row as Record<string, unknown>));
    },
    async exec(sql) {
      await client.query(sql);
    },
  };
}

let initializing = false;

async function rawQuery(sql: string, params: SqlValue[] = []): Promise<SqlRow[]> {
  if (getDbKind() === "postgres") {
    return pgQueryable(getPool()).query(sql, params);
  }
  return withSqliteLock(() => sqliteQueryable(getSqlite()).query(sql, params));
}

export async function query(sql: string, params: SqlValue[] = []): Promise<SqlRow[]> {
  if (!initializing) await ensureSqlReady();
  return rawQuery(sql, params);
}

export async function queryOne(sql: string, params: SqlValue[] = []): Promise<SqlRow | undefined> {
  const rows = await query(sql, params);
  return rows[0];
}

export async function execute(sql: string, params: SqlValue[] = []): Promise<void> {
  await query(sql, params);
}

export async function exec(sql: string): Promise<void> {
  if (!initializing) await ensureSqlReady();
  if (getDbKind() === "postgres") {
    await pgQueryable(getPool()).exec(sql);
    return;
  }
  await withSqliteLock(() => sqliteQueryable(getSqlite()).exec(sql));
}

export async function withTransaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
  if (!initializing) await ensureSqlReady();
  if (getDbKind() === "postgres") {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const result = await fn(pgQueryable(client));
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  return withSqliteLock(async () => {
    const db = getSqlite();
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = await fn(sqliteQueryable(db));
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  });
}

let initImpl: (() => Promise<void>) | null = null;

export function setSqlInitializer(fn: () => Promise<void>) {
  initImpl = fn;
}

export async function ensureSqlReady() {
  const current = state();
  if (!current.ready) {
    current.ready = (async () => {
      if (getDbKind() === "postgres") getPool();
      else getSqlite();
      if (!initImpl) throw new Error("DB 초기화가 준비되지 않았습니다.");
      initializing = true;
      try {
        await initImpl();
      } finally {
        initializing = false;
      }
    })().catch((error) => {
      current.ready = undefined;
      throw error;
    });
  }
  await current.ready;
}
