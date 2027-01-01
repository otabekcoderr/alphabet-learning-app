import { neon } from '@neondatabase/serverless';
import { generateAccountPublicId, isValidAccountPublicId } from './crypto.js';

export interface UserRow {
  id: string;
  public_id: string | null;
  provider: string;
  contact_key: string | null;
  contact_display: string;
  password_salt: string | null;
  password_hash: string | null;
  google_id: string | null;
  telegram_id: string | null;
  telegram_username: string | null;
  telegram_chat_id: string | null;
  tg_reminder_enabled: boolean;
  tg_reminder_hour: number;
  tg_bot_blocked: boolean;
  tg_weekly_report_enabled?: boolean;
  last_weekly_report_iso_week?: string | null;
  last_weekly_mastered_count?: number | null;
  last_weekly_w0_count?: number | null;
  consecutive_idle_weekly_reports?: number;
  last_practice_date: string | null;
  last_reminded_date: string | null;
  consecutive_missed_reminders: number;
  mastered_words_count: number;
  current_streak_days: number;
  subscription_plan?: string | null;
  subscription_expires_at?: string | Date | null;
  subscription_updated_at?: string | Date | null;
  display_name: string | null;
  avatar_url: string | null;
  child_name: string;
  avatar_id: string;
  created_at: string | Date;
  updated_at: string | Date;
}

let _sql: ReturnType<typeof neon> | null = null;
let _schemaPromise: Promise<void> | null = null;

export function isDbConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function getSql() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error('DATABASE_URL is not configured');
  }
  if (!_sql) {
    _sql = neon(url);
  }
  return _sql;
}

export function resetSchemaCache(): void {
  _schemaPromise = null;
}

async function runSchemaProbeAndEnsure(sql: ReturnType<typeof neon>): Promise<void> {
  try {
    const probe = (await sql`
      SELECT
        to_regclass('public.users') AS users_tbl,
        to_regclass('public.user_states') AS states_tbl,
        to_regclass('public.telegram_auth_codes') AS tg_codes_tbl,
        to_regclass('public.telegram_login_sessions') AS tg_login_tbl,
        to_regclass('public.parent_notifications') AS notifs_tbl,
        to_regclass('public.api_rate_limits') AS limits_tbl,
        to_regclass('public.subscription_requests') AS sub_req_tbl,
        to_regclass('public.promo_codes') AS promo_tbl,
        to_regclass('public.articles') AS articles_tbl,
        to_regclass('public.article_media') AS media_tbl,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'current_streak_days'
        ) AS has_users_v23,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'subscription_expires_at'
        ) AS has_users_sub,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'telegram_login_sessions' AND column_name = 'link_user_id'
        ) AS has_tg_link_col,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'articles' AND column_name = 'is_deleted'
        ) AS has_articles_deleted,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'articles' AND column_name = 'cover_url'
        ) AS has_articles_cover_url,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'articles' AND column_name = 'content_type'
        ) AS has_articles_content_type,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'articles' AND column_name = 'source_label'
        ) AS has_articles_source_label,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'tg_weekly_report_enabled'
        ) AS has_users_weekly_report
    `) as Array<{
      users_tbl: string | null;
      states_tbl: string | null;
      tg_codes_tbl: string | null;
      tg_login_tbl: string | null;
      notifs_tbl: string | null;
      limits_tbl: string | null;
      sub_req_tbl: string | null;
      promo_tbl: string | null;
      articles_tbl: string | null;
      media_tbl: string | null;
      has_users_v23: boolean;
      has_users_sub: boolean;
      has_tg_link_col: boolean;
      has_articles_deleted: boolean;
      has_articles_cover_url: boolean;
      has_articles_content_type: boolean;
      has_articles_source_label: boolean;
      has_users_weekly_report: boolean;
    }>;
    const ready = probe[0];
    if (
      ready?.users_tbl &&
      ready?.states_tbl &&
      ready?.tg_codes_tbl &&
      ready?.tg_login_tbl &&
      ready?.notifs_tbl &&
      ready?.limits_tbl &&
      ready?.sub_req_tbl &&
      ready?.promo_tbl &&
      ready?.articles_tbl &&
      ready?.media_tbl &&
      ready?.has_users_v23 &&
      ready?.has_users_sub &&
      ready?.has_tg_link_col &&
      ready?.has_articles_deleted &&
      ready?.has_articles_cover_url &&
      ready?.has_articles_content_type &&
      ready?.has_articles_source_label &&
      ready?.has_users_weekly_report
    ) {
      return;
    }
  } catch {
    // Fall through to idempotent DDL setup if probe fails
  }

  await sql`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      public_id TEXT UNIQUE,
      provider TEXT NOT NULL DEFAULT 'password',
      contact_key TEXT UNIQUE,
      contact_display TEXT NOT NULL,
      password_salt TEXT,
      password_hash TEXT,
      google_id TEXT UNIQUE,
      telegram_id TEXT UNIQUE,
      telegram_username TEXT,
      display_name TEXT,
      avatar_url TEXT,
      child_name TEXT NOT NULL DEFAULT 'Bolajon',
      avatar_id TEXT NOT NULL DEFAULT 'fox',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS public_id TEXT
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS tg_reminder_enabled BOOLEAN NOT NULL DEFAULT TRUE
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS tg_reminder_hour SMALLINT NOT NULL DEFAULT 19
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS tg_bot_blocked BOOLEAN NOT NULL DEFAULT FALSE
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS last_practice_date TEXT
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS last_reminded_date TEXT
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS consecutive_missed_reminders SMALLINT NOT NULL DEFAULT 0
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS mastered_words_count INTEGER NOT NULL DEFAULT 0
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS current_streak_days INTEGER NOT NULL DEFAULT 0
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_plan TEXT
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_updated_at TIMESTAMPTZ
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS tg_weekly_report_enabled BOOLEAN NOT NULL DEFAULT FALSE
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS last_weekly_report_iso_week TEXT
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS last_weekly_mastered_count INTEGER
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS last_weekly_w0_count SMALLINT
  `;
  await sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS consecutive_idle_weekly_reports SMALLINT NOT NULL DEFAULT 0
  `;
  await sql`
    UPDATE users
    SET telegram_chat_id = telegram_id
    WHERE telegram_chat_id IS NULL AND telegram_id IS NOT NULL
  `;
  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_public_id
    ON users (public_id)
    WHERE public_id IS NOT NULL
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_users_tg_reminders
    ON users (tg_reminder_hour, last_reminded_date)
    WHERE tg_reminder_enabled = TRUE AND tg_bot_blocked = FALSE AND telegram_chat_id IS NOT NULL
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_users_tg_weekly_reports
    ON users (last_weekly_report_iso_week)
    WHERE tg_weekly_report_enabled = TRUE AND tg_bot_blocked = FALSE AND telegram_chat_id IS NOT NULL
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS user_states (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      state_json JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS telegram_auth_codes (
      code_hash TEXT PRIMARY KEY,
      telegram_id TEXT NOT NULL,
      telegram_username TEXT,
      first_name TEXT NOT NULL DEFAULT '',
      last_name TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_tg_auth_codes_tg_id
    ON telegram_auth_codes (telegram_id, created_at DESC)
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS telegram_login_sessions (
      token_hash TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'pending',
      link_user_id TEXT,
      child_name TEXT,
      avatar_id TEXT,
      telegram_id TEXT,
      telegram_username TEXT,
      first_name TEXT NOT NULL DEFAULT '',
      last_name TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL,
      approved_at TIMESTAMPTZ,
      consumed_at TIMESTAMPTZ
    )
  `;
  await sql`
    ALTER TABLE telegram_login_sessions ADD COLUMN IF NOT EXISTS link_user_id TEXT
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_tg_login_sessions_expires
    ON telegram_login_sessions (expires_at)
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS parent_notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      title_uz TEXT NOT NULL,
      body_uz TEXT NOT NULL,
      read_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_parent_notifications_user
    ON parent_notifications (user_id, created_at DESC)
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS api_rate_limits (
      bucket_key TEXT PRIMARY KEY,
      hit_count INTEGER NOT NULL DEFAULT 1,
      reset_at TIMESTAMPTZ NOT NULL,
      alerted BOOLEAN NOT NULL DEFAULT FALSE
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_api_rate_limits_reset
    ON api_rate_limits (reset_at)
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS promo_codes (
      code TEXT PRIMARY KEY,
      discount_percent SMALLINT NOT NULL CHECK (discount_percent BETWEEN 1 AND 95),
      active BOOLEAN NOT NULL DEFAULT TRUE,
      uses_count INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS subscription_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plan_id TEXT NOT NULL,
      amount_uzs INTEGER NOT NULL,
      duration_days INTEGER NOT NULL,
      promo_code TEXT,
      discount_percent SMALLINT NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      telegram_file_id TEXT,
      telegram_message_id BIGINT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      reviewed_at TIMESTAMPTZ,
      reviewed_by TEXT
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_subscription_requests_user
    ON subscription_requests (user_id, created_at DESC)
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS articles (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      excerpt TEXT NOT NULL,
      body TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'reading_method',
      content_type TEXT NOT NULL DEFAULT 'article',
      source_label TEXT,
      cover_key TEXT NOT NULL DEFAULT 'zukko_reading',
      cover_url TEXT,
      read_minutes SMALLINT NOT NULL DEFAULT 4 CHECK (read_minutes BETWEEN 1 AND 30),
      is_published BOOLEAN NOT NULL DEFAULT FALSE,
      is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
      author_id TEXT,
      published_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    ALTER TABLE articles ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE
  `;
  await sql`
    ALTER TABLE articles ADD COLUMN IF NOT EXISTS cover_url TEXT
  `;
  await sql`
    ALTER TABLE articles ADD COLUMN IF NOT EXISTS content_type TEXT NOT NULL DEFAULT 'article'
  `;
  await sql`
    ALTER TABLE articles ADD COLUMN IF NOT EXISTS source_label TEXT
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_articles_published
    ON articles (is_published, is_deleted, published_at DESC, created_at DESC)
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS article_media (
      id TEXT PRIMARY KEY,
      sha256 TEXT UNIQUE NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 524288),
      data_base64 TEXT NOT NULL,
      uploaded_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_article_media_created
    ON article_media (created_at)
  `;
}

export async function ensureSchema(sqlOverride?: ReturnType<typeof neon>): Promise<void> {
  if (sqlOverride) {
    return runSchemaProbeAndEnsure(sqlOverride);
  }
  if (!_schemaPromise) {
    _schemaPromise = runSchemaProbeAndEnsure(getSql()).catch((err) => {
      _schemaPromise = null;
      throw err;
    });
  }
  return _schemaPromise;
}

export function isUniqueViolationError(err: unknown, hint?: string): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; constraint?: unknown; message?: unknown };
  const isUnique =
    record.code === '23505' ||
    (typeof record.message === 'string' &&
      record.message.toLowerCase().includes('unique'));
  if (!isUnique) return false;
  if (!hint) return true;
  const hay = `${typeof record.constraint === 'string' ? record.constraint : ''} ${
    typeof record.message === 'string' ? record.message : ''
  }`.toLowerCase();
  return hay.includes(hint.toLowerCase());
}

export async function ensureUserPublicId(user: UserRow): Promise<UserRow> {
  if (isValidAccountPublicId(user.public_id)) {
    return user;
  }

  const sql = getSql();
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateAccountPublicId();
    try {
      const updated = (await sql`
        UPDATE users
        SET public_id = ${candidate}, updated_at = NOW()
        WHERE id = ${user.id} AND (public_id IS NULL OR public_id !~ '^[0-9]{8}$')
        RETURNING *
      `) as UserRow[];
      if (updated[0]) {
        return updated[0];
      }
      const fetched = (await sql`
        SELECT * FROM users WHERE id = ${user.id} LIMIT 1
      `) as UserRow[];
      if (isValidAccountPublicId(fetched[0]?.public_id)) {
        return fetched[0];
      }
    } catch (err) {
      if (isUniqueViolationError(err) && attempt < 4) {
        continue;
      }
      throw err;
    }
  }

  throw new Error('Could not assign unique public_id to user');
}

export function userRowToSession(row: UserRow, signedInAt = new Date().toISOString()) {
  const createdAt =
    row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at);
  return {
    id: row.id,
    publicId: row.public_id ?? undefined,
    contact: row.contact_display,
    createdAt,
    signedInAt,
    provider: (row.provider === 'google' || row.provider === 'telegram'
      ? row.provider
      : 'password') as 'password' | 'google' | 'telegram',
    avatarUrl: row.avatar_url ?? undefined,
  };
}
