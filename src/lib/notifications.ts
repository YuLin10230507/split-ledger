import crypto from "node:crypto";
import * as webpush from "web-push";
import { getDb, runInTransaction } from "./db";
import { realtimeHub } from "./realtime";
import type { AppNotification, NotificationType } from "./types";

interface StoredPushSubscription {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}

function rowToNotification(row: Record<string, unknown>): AppNotification {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    type: String(row.type) as NotificationType,
    title: String(row.title),
    body: String(row.body),
    url: String(row.url || "/"),
    groupId: row.group_id ? String(row.group_id) : null,
    friendUserId: row.friend_user_id ? String(row.friend_user_id) : null,
    readAt: row.read_at ? String(row.read_at) : null,
    createdAt: String(row.created_at),
  };
}

/**
 * Returns stable VAPID keys: uses env vars if provided, otherwise persists
 * auto-generated keys inside SQLite app_settings so subscriptions survive redeploys.
 */
export function getVapidKeys(): VapidKeys {
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:admin@splitledger.app";
  const envPublic = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
  if (envPublic && envPrivate) {
    return { publicKey: envPublic, privateKey: envPrivate, subject };
  }

  const db = getDb();
  const readKey = (k: string): string | null => {
    const row = db.prepare("SELECT value FROM app_settings WHERE key = ?").get(k) as
      | { value: string }
      | undefined;
    return row?.value ? String(row.value) : null;
  };

  const existingPublic = readKey("vapid_public_key");
  const existingPrivate = readKey("vapid_private_key");
  if (existingPublic && existingPrivate) {
    return { publicKey: existingPublic, privateKey: existingPrivate, subject };
  }

  const generated = webpush.generateVAPIDKeys();
  const now = new Date().toISOString();

  runInTransaction(db, () => {
    const checkPub = readKey("vapid_public_key");
    const checkPriv = readKey("vapid_private_key");
    if (!checkPub || !checkPriv) {
      const upsert = db.prepare(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      );
      upsert.run("vapid_public_key", generated.publicKey, now);
      upsert.run("vapid_private_key", generated.privateKey, now);
    }
  });

  return {
    publicKey: readKey("vapid_public_key") ?? generated.publicKey,
    privateKey: readKey("vapid_private_key") ?? generated.privateKey,
    subject,
  };
}

export function getVapidPublicKey(): string {
  return getVapidKeys().publicKey;
}

export function savePushSubscription(
  userId: string,
  subscription: {
    endpoint: string;
    keys: {
      p256dh: string;
      auth: string;
    };
  },
  userAgent = ""
): { id: string } {
  const endpoint = String(subscription.endpoint ?? "").trim();
  const p256dh = String(subscription.keys?.p256dh ?? "").trim();
  const auth = String(subscription.keys?.auth ?? "").trim();

  if (!endpoint || !p256dh || !auth) {
    throw new Error("推播訂閱資料不完整");
  }
  if (!endpoint.startsWith("https://")) {
    throw new Error("推播端點格式不正確");
  }

  const db = getDb();
  const now = new Date().toISOString();
  const existing = db
    .prepare("SELECT id FROM push_subscriptions WHERE endpoint = ?")
    .get(endpoint) as { id: string } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE push_subscriptions
       SET user_id = ?, p256dh = ?, auth = ?, user_agent = ?, updated_at = ?
       WHERE id = ?`
    ).run(userId, p256dh, auth, userAgent.slice(0, 300), now, existing.id);
    return { id: existing.id };
  }

  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, userId, endpoint, p256dh, auth, userAgent.slice(0, 300), now, now);

  return { id };
}

export function removePushSubscription(userId: string, endpoint?: string | null): number {
  const db = getDb();
  if (endpoint && endpoint.trim()) {
    const res = db
      .prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?")
      .run(userId, endpoint.trim());
    return Number(res.changes ?? 0);
  }
  const res = db.prepare("DELETE FROM push_subscriptions WHERE user_id = ?").run(userId);
  return Number(res.changes ?? 0);
}

export function countUserPushSubscriptions(userId: string): number {
  const db = getDb();
  const row = db
    .prepare("SELECT COUNT(*) AS cnt FROM push_subscriptions WHERE user_id = ?")
    .get(userId) as { cnt: number };
  return Number(row?.cnt ?? 0);
}

function listUserPushSubscriptions(userId: string): StoredPushSubscription[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT id, user_id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?")
    .all(userId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    endpoint: String(r.endpoint),
    p256dh: String(r.p256dh),
    auth: String(r.auth),
  }));
}

export function listUserNotifications(userId: string, limit = 40): AppNotification[] {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const rows = db
    .prepare(
      `SELECT * FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC, rowid DESC
       LIMIT ?`
    )
    .all(userId, safeLimit) as Array<Record<string, unknown>>;
  return rows.map(rowToNotification);
}

export function countUnreadNotifications(userId: string): number {
  const db = getDb();
  const row = db
    .prepare("SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND read_at IS NULL")
    .get(userId) as { cnt: number };
  return Number(row?.cnt ?? 0);
}

export function markNotificationsRead(userId: string, notificationId?: string): number {
  const db = getDb();
  const now = new Date().toISOString();
  if (notificationId && notificationId.trim()) {
    const res = db
      .prepare(
        "UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL"
      )
      .run(now, notificationId.trim(), userId);
    return Number(res.changes ?? 0);
  }
  const res = db
    .prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL")
    .run(now, userId);
  return Number(res.changes ?? 0);
}

export function markDmNotificationsRead(userId: string, friendUserId: string): number {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `UPDATE notifications
       SET read_at = ?
       WHERE user_id = ? AND type = 'dm' AND friend_user_id = ? AND read_at IS NULL`
    )
    .run(now, userId, friendUserId);
  return Number(res.changes ?? 0);
}

export function markFriendRequestNotificationsRead(userId: string, friendUserId: string): number {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `UPDATE notifications
       SET read_at = ?
       WHERE user_id = ? AND type = 'friend_request' AND friend_user_id = ? AND read_at IS NULL`
    )
    .run(now, userId, friendUserId);
  return Number(res.changes ?? 0);
}

export async function sendWebPushToUser(
  userId: string,
  payload: {
    title: string;
    body: string;
    url?: string;
    tag?: string;
    badgeCount?: number;
  }
): Promise<{ sent: number; failed: number; subscriptionCount: number }> {
  const subs = listUserPushSubscriptions(userId);
  if (subs.length === 0) {
    return { sent: 0, failed: 0, subscriptionCount: 0 };
  }

  const vapid = getVapidKeys();
  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  const badgeCount = payload.badgeCount ?? countUnreadNotifications(userId);
  const messageJson = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || "/",
    tag: payload.tag || "splitledger",
    badgeCount,
  });

  let sent = 0;
  let failed = 0;
  const db = getDb();

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          messageJson,
          {
            TTL: 60 * 60 * 12,
            urgency: "high",
          }
        );
        sent += 1;
      } catch (err: unknown) {
        failed += 1;
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        // Prune expired or unsubscribed push endpoints automatically
        if (statusCode === 404 || statusCode === 410) {
          db.prepare("DELETE FROM push_subscriptions WHERE id = ?").run(sub.id);
        }
      }
    })
  );

  return { sent, failed, subscriptionCount: subs.length };
}

export function notifyUser(input: {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  url?: string;
  groupId?: string | null;
  friendUserId?: string | null;
  skipPush?: boolean;
}): AppNotification {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const url = input.url || "/";
  const groupId = input.groupId ?? null;
  const friendUserId = input.friendUserId ?? null;

  db.prepare(
    `INSERT INTO notifications (id, user_id, type, title, body, url, group_id, friend_user_id, read_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`
  ).run(id, input.userId, input.type, input.title, input.body, url, groupId, friendUserId, now);

  // Keep per-user notification history tidy (latest 100 entries)
  db.prepare(
    `DELETE FROM notifications
     WHERE user_id = ?
       AND id NOT IN (
         SELECT id FROM notifications
         WHERE user_id = ?
         ORDER BY created_at DESC, rowid DESC
         LIMIT 100
       )`
  ).run(input.userId, input.userId);

  const notification: AppNotification = {
    id,
    userId: input.userId,
    type: input.type,
    title: input.title,
    body: input.body,
    url,
    groupId,
    friendUserId,
    readAt: null,
    createdAt: now,
  };

  realtimeHub.broadcastUser(input.userId, "notification", {
    notificationId: notification.id,
    notificationType: notification.type,
    title: notification.title,
    body: notification.body,
    groupId: notification.groupId,
    friendUserId: notification.friendUserId,
  });

  if (!input.skipPush && process.env.NODE_ENV !== "test") {
    void sendWebPushToUser(input.userId, {
      title: notification.title,
      body: notification.body,
      url: notification.url,
      tag: `${notification.type}-${notification.groupId ?? notification.friendUserId ?? notification.id}`,
    });
  }

  return notification;
}

export function notifyGroupMembers(input: {
  groupId: string;
  shareCode: string;
  actorUserId: string;
  type: "expense" | "settlement";
  title: string;
  body: string;
}): AppNotification[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT DISTINCT user_id FROM members
       WHERE group_id = ? AND user_id IS NOT NULL AND user_id != ?`
    )
    .all(input.groupId, input.actorUserId) as Array<{ user_id: string }>;

  const created: AppNotification[] = [];
  for (const r of rows) {
    const uid = String(r.user_id);
    if (!uid) continue;
    created.push(
      notifyUser({
        userId: uid,
        type: input.type,
        title: input.title,
        body: input.body,
        url: `/g/${input.shareCode}`,
        groupId: input.groupId,
      })
    );
  }
  return created;
}

export async function sendTestPushToUser(
  userId: string
): Promise<{ sent: number; failed: number; subscriptionCount: number }> {
  return sendWebPushToUser(userId, {
    title: "SplitLedger 推播測試成功",
    body: "太好了！以後有新記帳、還款或好友私訊都會即時通知你。",
    url: "/",
    tag: "splitledger-test",
  });
}
