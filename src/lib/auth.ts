import crypto from "node:crypto";
import { cookies } from "next/headers";
import { AVATAR_PALETTE } from "./constants";
import { getDb, runInTransaction } from "./db";
import { DEFAULT_THEME_HEX } from "./themes";
import type { UserProfile } from "./types";

export const SESSION_COOKIE_NAME = "split_ledger_session";
const SESSION_TTL_DAYS = 30;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function rowToUser(r: Record<string, unknown>): UserProfile {
  return {
    id: String(r.id),
    email: String(r.email),
    provider: String(r.provider) as UserProfile["provider"],
    displayName: String(r.display_name),
    handle: String(r.handle),
    avatarUrl: r.avatar_url ? String(r.avatar_url) : null,
    avatarColor: String(r.avatar_color || DEFAULT_THEME_HEX),
    paymentNote: String(r.payment_note || ""),
    defaultCurrency: String(r.default_currency || "TWD"),
    themeHex: String(r.theme_hex || DEFAULT_THEME_HEX),
    createdAt: String(r.created_at),
  };
}

function normalizeHandle(raw: string | undefined, fallbackPrefix: string): string {
  const cleaned = (raw ?? "")
    .trim()
    .replace(/^@+/, "")
    .replace(/[^a-zA-Z0-9_.-]/g, "")
    .toLowerCase();
  if (cleaned.length >= 2) return `@${cleaned}`;
  const base = fallbackPrefix.replace(/[^a-zA-Z0-9]/g, "").toLowerCase().slice(0, 8) || "user";
  return `@${base}_${crypto.randomBytes(2).toString("hex")}`;
}

export function createSessionToken(userId: string): { token: string; expiresAt: string } {
  const db = getDb();
  const token = crypto.randomBytes(32).toString("hex");
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_DAYS * 86400 * 1000);
  db.prepare(
    "INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)"
  ).run(token, userId, expires.toISOString(), now.toISOString());
  return { token, expiresAt: expires.toISOString() };
}

export async function setSessionCookie(token: string, expiresAt: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    const db = getDb();
    db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
  }
  store.delete(SESSION_COOKIE_NAME);
}

export async function getCurrentUser(): Promise<UserProfile | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.* FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.token = ? AND s.expires_at > ?`
    )
    .get(token, new Date().toISOString()) as Record<string, unknown> | undefined;

  if (!row) return null;
  return rowToUser(row);
}

/**
 * Links any unlinked group member rows (user_id IS NULL) whose name matches this user's displayName,
 * so friends who added their name to a group before registering automatically stay connected.
 */
export function linkUnclaimedMembersForUser(user: {
  id: string;
  displayName: string;
  avatarColor: string;
  avatarUrl: string | null;
}): number {
  const db = getDb();
  const normalized = user.displayName.trim().toLowerCase();
  if (!normalized) return 0;
  const result = db
    .prepare(
      `UPDATE members
       SET user_id = ?, avatar_color = ?, avatar_url = COALESCE(avatar_url, ?)
       WHERE user_id IS NULL AND LOWER(TRIM(name)) = ?`
    )
    .run(user.id, user.avatarColor, user.avatarUrl, normalized);
  return Number(result.changes ?? 0);
}

export function registerWithEmail(input: {
  email: string;
  password: string;
  displayName: string;
  handle?: string;
}): UserProfile {
  const db = getDb();
  const email = input.email.trim().toLowerCase();
  const displayName = input.displayName.trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("請輸入有效的電子信箱格式");
  }
  if (input.password.length < 8) {
    throw new Error("密碼長度至少須為 8 個字元");
  }
  if (!displayName) {
    throw new Error("請輸入顯示暱稱");
  }

  const dupEmail = db.prepare("SELECT id FROM users WHERE LOWER(email) = ?").get(email);
  if (dupEmail) {
    throw new Error("此電子信箱已註冊，請直接登入");
  }

  let handle = normalizeHandle(input.handle, email.split("@")[0]);
  const dupHandle = db.prepare("SELECT id FROM users WHERE LOWER(handle) = LOWER(?)").get(handle);
  if (dupHandle) {
    handle = `${handle}_${crypto.randomBytes(2).toString("hex")}`;
  }

  const countRow = db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number };
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const color = AVATAR_PALETTE[countRow.c % AVATAR_PALETTE.length];

  db.prepare(
    `INSERT INTO users (
      id, email, password_hash, provider, provider_sub, display_name, handle,
      avatar_url, avatar_color, payment_note, default_currency, theme_hex, created_at, updated_at
    ) VALUES (?, ?, ?, 'email', NULL, ?, ?, NULL, ?, '', 'TWD', ?, ?, ?)`
  ).run(id, email, hashPassword(input.password), displayName, handle, color, DEFAULT_THEME_HEX, now, now);

  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as Record<string, unknown>;
  const user = rowToUser(row);
  linkUnclaimedMembersForUser(user);
  return user;
}

export function loginWithEmail(input: { email: string; password: string }): UserProfile {
  const db = getDb();
  const email = input.email.trim().toLowerCase();
  const row = db.prepare("SELECT * FROM users WHERE LOWER(email) = ?").get(email) as
    | Record<string, unknown>
    | undefined;

  if (!row || !verifyPassword(input.password, row.password_hash ? String(row.password_hash) : null)) {
    throw new Error("電子信箱或密碼不正確");
  }
  const user = rowToUser(row);
  linkUnclaimedMembersForUser(user);
  return user;
}

export function upsertOAuthUser(input: {
  provider: "google" | "apple";
  providerSub: string;
  email: string;
  displayName: string;
  avatarUrl?: string | null;
}): UserProfile {
  const db = getDb();
  const email = input.email.trim().toLowerCase();
  const existing = db
    .prepare(
      "SELECT * FROM users WHERE (provider = ? AND provider_sub = ?) OR LOWER(email) = ?"
    )
    .get(input.provider, input.providerSub, email) as Record<string, unknown> | undefined;

  const now = new Date().toISOString();
  if (existing) {
    db.prepare(
      `UPDATE users SET provider_sub = COALESCE(provider_sub, ?), avatar_url = COALESCE(avatar_url, ?), updated_at = ? WHERE id = ?`
    ).run(input.providerSub, input.avatarUrl ?? null, now, String(existing.id));
    const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(String(existing.id)) as Record<
      string,
      unknown
    >;
    return rowToUser(updated);
  }

  const countRow = db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number };
  const id = crypto.randomUUID();
  const color = AVATAR_PALETTE[countRow.c % AVATAR_PALETTE.length];
  let handle = normalizeHandle(undefined, email.split("@")[0]);
  if (db.prepare("SELECT id FROM users WHERE LOWER(handle) = LOWER(?)").get(handle)) {
    handle = `${handle}_${crypto.randomBytes(2).toString("hex")}`;
  }

  db.prepare(
    `INSERT INTO users (
      id, email, password_hash, provider, provider_sub, display_name, handle,
      avatar_url, avatar_color, payment_note, default_currency, theme_hex, created_at, updated_at
    ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, '', 'TWD', ?, ?, ?)`
  ).run(
    id,
    email,
    input.provider,
    input.providerSub,
    input.displayName.trim() || email.split("@")[0],
    handle,
    input.avatarUrl ?? null,
    color,
    DEFAULT_THEME_HEX,
    now,
    now
  );

  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as Record<string, unknown>;
  return rowToUser(row);
}

export function updateUserProfile(
  userId: string,
  input: {
    displayName?: string;
    handle?: string;
    avatarUrl?: string | null;
    avatarColor?: string;
    paymentNote?: string;
    defaultCurrency?: string;
    themeHex?: string;
  }
): UserProfile {
  const db = getDb();
  const existingRow = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as
    | Record<string, unknown>
    | undefined;
  if (!existingRow) throw new Error("找不到使用者帳號");
  const existing = rowToUser(existingRow);

  const nextName = input.displayName !== undefined ? input.displayName.trim() : existing.displayName;
  if (!nextName) throw new Error("顯示暱稱不可為空");

  let nextHandle = existing.handle;
  if (input.handle !== undefined && input.handle.trim() !== existing.handle) {
    const candidate = input.handle.trim().startsWith("@")
      ? input.handle.trim().toLowerCase()
      : `@${input.handle.trim().toLowerCase()}`;
    if (!/^@[a-z0-9_.-]{2,24}$/.test(candidate)) {
      throw new Error("好友 ID 僅能使用 2–24 碼英數、底線或點號");
    }
    const conflict = db
      .prepare("SELECT id FROM users WHERE LOWER(handle) = LOWER(?) AND id != ?")
      .get(candidate, userId);
    if (conflict) throw new Error(`好友 ID ${candidate} 已被其他人使用`);
    nextHandle = candidate;
  }

  // Guard avatar data URL size (max 450 KB)
  let nextAvatarUrl = input.avatarUrl !== undefined ? input.avatarUrl : existing.avatarUrl;
  if (nextAvatarUrl && nextAvatarUrl.length > 460000) {
    throw new Error("頭像圖片過大，請選擇較小的圖片");
  }

  const nextColor = input.avatarColor || existing.avatarColor;
  const nextPayment = input.paymentNote !== undefined ? input.paymentNote.trim() : existing.paymentNote;
  const nextCurrency = input.defaultCurrency?.toUpperCase() || existing.defaultCurrency;
  const nextTheme = input.themeHex || existing.themeHex;
  const now = new Date().toISOString();

  runInTransaction(db, () => {
    db.prepare(
      `UPDATE users SET
        display_name = ?, handle = ?, avatar_url = ?, avatar_color = ?,
        payment_note = ?, default_currency = ?, theme_hex = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      nextName,
      nextHandle,
      nextAvatarUrl,
      nextColor,
      nextPayment,
      nextCurrency,
      nextTheme,
      now,
      userId
    );

    // Sync updated display name and avatar across linked group memberships
    db.prepare(
      "UPDATE members SET name = ?, avatar_color = ?, avatar_url = ? WHERE user_id = ?"
    ).run(nextName, nextColor, nextAvatarUrl, userId);
  });

  const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as Record<
    string,
    unknown
  >;
  return rowToUser(updated);
}

/**
 * Permanently deletes a user account and revokes all active sessions.
 * Required by Apple App Store Review Guideline 5.1.1(v).
 */
export function deleteUserAccount(userId: string): void {
  const db = getDb();
  runInTransaction(db, () => {
    // Anonymize member link without breaking shared historical expense math for other group members
    db.prepare("UPDATE members SET user_id = NULL, avatar_url = NULL WHERE user_id = ?").run(
      userId
    );
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM users WHERE id = ?").run(userId);
  });
}
