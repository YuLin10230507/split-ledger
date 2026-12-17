import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const globalForDb = globalThis as unknown as {
  __splitLedgerDb?: DatabaseSync;
};

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = DELETE;
    PRAGMA synchronous = FULL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS groups (
      id TEXT PRIMARY KEY,
      share_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'dining',
      base_currency TEXT NOT NULL DEFAULT 'TWD',
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS members (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL,
      name TEXT NOT NULL,
      avatar_color TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS group_rates (
      group_id TEXT NOT NULL,
      currency TEXT NOT NULL,
      rate_to_base REAL NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (group_id, currency),
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'other',
      amount REAL NOT NULL,
      currency TEXT NOT NULL,
      exchange_rate REAL NOT NULL DEFAULT 1,
      base_amount REAL NOT NULL,
      payer_id TEXT NOT NULL,
      split_type TEXT NOT NULL DEFAULT 'equal',
      service_fee_rate REAL NOT NULL DEFAULT 0,
      expense_date TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      is_settlement INTEGER NOT NULL DEFAULT 0,
      recurring_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY (payer_id) REFERENCES members(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS expense_splits (
      id TEXT PRIMARY KEY,
      expense_id TEXT NOT NULL,
      member_id TEXT NOT NULL,
      share_value REAL NOT NULL DEFAULT 1,
      owed_amount REAL NOT NULL,
      owed_base_amount REAL NOT NULL,
      FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS expense_items (
      id TEXT PRIMARY KEY,
      expense_id TEXT NOT NULL,
      name TEXT NOT NULL,
      amount REAL NOT NULL,
      consumer_ids_json TEXT NOT NULL,
      FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS recurring_rules (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'utilities',
      amount REAL NOT NULL,
      currency TEXT NOT NULL,
      payer_id TEXT NOT NULL,
      split_type TEXT NOT NULL DEFAULT 'equal',
      split_config_json TEXT NOT NULL DEFAULT '{}',
      participant_ids_json TEXT NOT NULL DEFAULT '[]',
      frequency TEXT NOT NULL DEFAULT 'monthly',
      next_due_date TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY (payer_id) REFERENCES members(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      provider TEXT NOT NULL DEFAULT 'email',
      provider_sub TEXT,
      display_name TEXT NOT NULL,
      handle TEXT NOT NULL UNIQUE,
      avatar_url TEXT,
      avatar_color TEXT NOT NULL DEFAULT '#4E6E62',
      payment_note TEXT NOT NULL DEFAULT '',
      default_currency TEXT NOT NULL DEFAULT 'TWD',
      theme_hex TEXT NOT NULL DEFAULT '#4E6E62',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS friends (
      id TEXT PRIMARY KEY,
      handle TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      avatar_color TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS friendships (
      id TEXT PRIMARY KEY,
      requester_id TEXT NOT NULL,
      addressee_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(requester_id, addressee_id),
      FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (addressee_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS direct_messages (
      id TEXT PRIMARY KEY,
      sender_id TEXT NOT NULL,
      recipient_id TEXT NOT NULL,
      body TEXT NOT NULL,
      image_url TEXT,
      reply_to_id TEXT,
      reactions_json TEXT NOT NULL DEFAULT '{}',
      recalled_at TEXT,
      read_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      url TEXT NOT NULL DEFAULT '/',
      group_id TEXT,
      friend_user_id TEXT,
      read_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_members_group ON members(group_id);
    CREATE INDEX IF NOT EXISTS idx_expenses_group_date ON expenses(group_id, expense_date DESC);
    CREATE INDEX IF NOT EXISTS idx_splits_expense ON expense_splits(expense_id);
    CREATE INDEX IF NOT EXISTS idx_items_expense ON expense_items(expense_id);
    CREATE INDEX IF NOT EXISTS idx_recurring_group ON recurring_rules(group_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_friendships_requester ON friendships(requester_id, status);
    CREATE INDEX IF NOT EXISTS idx_friendships_addressee ON friendships(addressee_id, status);
    CREATE INDEX IF NOT EXISTS idx_dm_pair_created ON direct_messages(sender_id, recipient_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_dm_recipient_unread ON direct_messages(recipient_id, read_at);
    CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, read_at);
  `);

  // Safe additive column migrations for existing databases
  const memberCols = db.prepare("PRAGMA table_info(members)").all() as Array<{ name: string }>;
  const colNames = new Set(memberCols.map((c) => c.name));
  if (!colNames.has("user_id")) {
    db.exec("ALTER TABLE members ADD COLUMN user_id TEXT");
  }
  if (!colNames.has("avatar_url")) {
    db.exec("ALTER TABLE members ADD COLUMN avatar_url TEXT");
  }

  const dmCols = db.prepare("PRAGMA table_info(direct_messages)").all() as Array<{ name: string }>;
  const dmColNames = new Set(dmCols.map((c) => c.name));
  if (!dmColNames.has("image_url")) {
    db.exec("ALTER TABLE direct_messages ADD COLUMN image_url TEXT");
  }
  if (!dmColNames.has("reply_to_id")) {
    db.exec("ALTER TABLE direct_messages ADD COLUMN reply_to_id TEXT");
  }
  if (!dmColNames.has("reactions_json")) {
    db.exec("ALTER TABLE direct_messages ADD COLUMN reactions_json TEXT NOT NULL DEFAULT '{}'");
  }
  if (!dmColNames.has("recalled_at")) {
    db.exec("ALTER TABLE direct_messages ADD COLUMN recalled_at TEXT");
  }

  // Clean up legacy seeded demo friends from earlier versions without touching real user data
  db.exec(`
    DELETE FROM friends WHERE handle IN (
      '@ming_lin', '@yijun_c', '@hao_chang', '@yutong_w',
      '@poyu_chou', '@jiaying_t', '@han_wu', '@yawen_hsu'
    );
  `);

  // Repair any linked member whose name was previously saved as literal '我'
  db.exec(`
    UPDATE members
    SET name = (SELECT u.display_name FROM users u WHERE u.id = members.user_id)
    WHERE user_id IS NOT NULL
      AND TRIM(name) = '我'
      AND EXISTS (SELECT 1 FROM users u WHERE u.id = members.user_id);
  `);
}

export function getDb(): DatabaseSync {
  if (globalForDb.__splitLedgerDb) {
    return globalForDb.__splitLedgerDb;
  }

  const dbPath =
    process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "split-ledger.db");
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  initSchema(db);
  globalForDb.__splitLedgerDb = db;
  return db;
}

export function runInTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
