import crypto from "node:crypto";
import { getDb, runInTransaction } from "./db";
import type { DirectMessage, Friend, FriendRequest, SocialOverview } from "./types";

const MAX_MESSAGE_LENGTH = 2000;

function rowToDirectMessage(row: Record<string, unknown>): DirectMessage {
  return {
    id: String(row.id),
    senderId: String(row.sender_id),
    recipientId: String(row.recipient_id),
    body: String(row.body),
    readAt: row.read_at ? String(row.read_at) : null,
    createdAt: String(row.created_at),
  };
}

export function areUsersFriends(userA: string, userB: string): boolean {
  if (!userA || !userB || userA === userB) return false;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id FROM friendships
       WHERE status = 'accepted'
         AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))
       LIMIT 1`
    )
    .get(userA, userB, userB, userA);
  return Boolean(row);
}

export function getFriendUserIds(currentUserId: string): string[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS friend_user_id
       FROM friendships
       WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)`
    )
    .all(currentUserId, currentUserId, currentUserId) as Array<{ friend_user_id: string }>;
  return rows.map((r) => String(r.friend_user_id));
}

export function getSocialOverview(currentUserId: string): SocialOverview {
  const db = getDb();

  const friendRows = db
    .prepare(
      `SELECT
        f.id AS friendship_id,
        f.created_at AS friendship_created_at,
        f.updated_at AS friendship_updated_at,
        u.id AS user_id,
        u.handle,
        u.display_name,
        u.avatar_url,
        u.avatar_color,
        u.payment_note
       FROM friendships f
       INNER JOIN users u
         ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
       WHERE f.status = 'accepted'
         AND (f.requester_id = ? OR f.addressee_id = ?)`
    )
    .all(currentUserId, currentUserId, currentUserId) as Array<Record<string, unknown>>;

  const unreadRows = db
    .prepare(
      `SELECT sender_id, COUNT(*) AS cnt
       FROM direct_messages
       WHERE recipient_id = ? AND read_at IS NULL
       GROUP BY sender_id`
    )
    .all(currentUserId) as Array<{ sender_id: string; cnt: number }>;

  const unreadByFriend = new Map<string, number>();
  for (const r of unreadRows) {
    unreadByFriend.set(String(r.sender_id), Number(r.cnt));
  }

  const lastMessageStmt = db.prepare(
    `SELECT * FROM direct_messages
     WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)
     ORDER BY created_at DESC, rowid DESC
     LIMIT 1`
  );

  const friends: Friend[] = friendRows.map((row) => {
    const friendUserId = String(row.user_id);
    const lastRow = lastMessageStmt.get(
      currentUserId,
      friendUserId,
      friendUserId,
      currentUserId
    ) as Record<string, unknown> | undefined;

    return {
      id: String(row.friendship_id),
      userId: friendUserId,
      handle: String(row.handle),
      name: String(row.display_name),
      avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
      avatarColor: String(row.avatar_color || "#4E6E62"),
      paymentNote: String(row.payment_note || ""),
      createdAt: String(row.friendship_created_at),
      lastMessage: lastRow ? rowToDirectMessage(lastRow) : null,
      unreadCount: unreadByFriend.get(friendUserId) ?? 0,
    };
  });

  // Sort like a chat app: most recently active conversation first, then newest friend / name
  friends.sort((a, b) => {
    const timeA = a.lastMessage?.createdAt ?? a.createdAt;
    const timeB = b.lastMessage?.createdAt ?? b.createdAt;
    if (timeA !== timeB) return timeB.localeCompare(timeA);
    return a.name.localeCompare(b.name, "zh-Hant");
  });

  const incomingRows = db
    .prepare(
      `SELECT
        f.id AS friendship_id,
        f.created_at AS request_created_at,
        u.id AS user_id,
        u.handle,
        u.display_name,
        u.avatar_url,
        u.avatar_color
       FROM friendships f
       INNER JOIN users u ON u.id = f.requester_id
       WHERE f.addressee_id = ? AND f.status = 'pending'
       ORDER BY f.created_at DESC`
    )
    .all(currentUserId) as Array<Record<string, unknown>>;

  const incomingRequests: FriendRequest[] = incomingRows.map((row) => ({
    id: String(row.friendship_id),
    direction: "incoming",
    userId: String(row.user_id),
    handle: String(row.handle),
    name: String(row.display_name),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    avatarColor: String(row.avatar_color || "#4E6E62"),
    createdAt: String(row.request_created_at),
  }));

  const outgoingRows = db
    .prepare(
      `SELECT
        f.id AS friendship_id,
        f.created_at AS request_created_at,
        u.id AS user_id,
        u.handle,
        u.display_name,
        u.avatar_url,
        u.avatar_color
       FROM friendships f
       INNER JOIN users u ON u.id = f.addressee_id
       WHERE f.requester_id = ? AND f.status = 'pending'
       ORDER BY f.created_at DESC`
    )
    .all(currentUserId) as Array<Record<string, unknown>>;

  const outgoingRequests: FriendRequest[] = outgoingRows.map((row) => ({
    id: String(row.friendship_id),
    direction: "outgoing",
    userId: String(row.user_id),
    handle: String(row.handle),
    name: String(row.display_name),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    avatarColor: String(row.avatar_color || "#4E6E62"),
    createdAt: String(row.request_created_at),
  }));

  const totalUnreadMessages = friends.reduce((sum, f) => sum + f.unreadCount, 0);

  return {
    friends,
    incomingRequests,
    outgoingRequests,
    totalUnreadMessages,
    totalPendingRequests: incomingRequests.length,
  };
}

export function sendFriendRequest(
  currentUserId: string,
  rawQuery: string
): {
  status: "pending" | "accepted";
  friendshipId: string;
  targetUserId: string;
  targetName: string;
  targetHandle: string;
} {
  const db = getDb();
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    throw new Error("請輸入對方的好友 ID（如 @alex）或註冊信箱");
  }

  const normalizedEmail = trimmed.toLowerCase();
  const normalizedHandle = trimmed.startsWith("@")
    ? trimmed.toLowerCase()
    : `@${trimmed.toLowerCase()}`;

  const target = db
    .prepare(
      `SELECT id, display_name, handle FROM users
       WHERE LOWER(email) = ? OR LOWER(handle) = ?
       LIMIT 1`
    )
    .get(normalizedEmail, normalizedHandle) as
    | { id: string; display_name: string; handle: string }
    | undefined;

  if (!target) {
    throw new Error("找不到此帳號，請確認對方的好友 ID（@handle）或註冊信箱");
  }

  if (target.id === currentUserId) {
    throw new Error("不能加自己為好友");
  }

  const existing = db
    .prepare(
      `SELECT * FROM friendships
       WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)
       LIMIT 1`
    )
    .get(currentUserId, target.id, target.id, currentUserId) as
    | { id: string; requester_id: string; addressee_id: string; status: string }
    | undefined;

  const now = new Date().toISOString();

  if (existing) {
    if (existing.status === "accepted") {
      throw new Error(`${target.display_name}（${target.handle}）已經是你的好友了`);
    }
    if (existing.requester_id === currentUserId) {
      throw new Error(`已送出好友邀請給 ${target.display_name}，等待對方確認中`);
    }
    // The other user already sent a pending request — auto-accept immediately
    db.prepare("UPDATE friendships SET status = 'accepted', updated_at = ? WHERE id = ?").run(
      now,
      existing.id
    );
    return {
      status: "accepted",
      friendshipId: existing.id,
      targetUserId: target.id,
      targetName: target.display_name,
      targetHandle: target.handle,
    };
  }

  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO friendships (id, requester_id, addressee_id, status, created_at, updated_at)
     VALUES (?, ?, ?, 'pending', ?, ?)`
  ).run(id, currentUserId, target.id, now, now);

  return {
    status: "pending",
    friendshipId: id,
    targetUserId: target.id,
    targetName: target.display_name,
    targetHandle: target.handle,
  };
}

export function respondToFriendRequest(
  currentUserId: string,
  friendshipId: string,
  action: "accept" | "decline"
): { otherUserId: string; status: "accepted" | "declined" } {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM friendships WHERE id = ? AND addressee_id = ? AND status = 'pending'")
    .get(friendshipId, currentUserId) as
    | { id: string; requester_id: string; addressee_id: string }
    | undefined;

  if (!row) {
    throw new Error("找不到此好友邀請或已處理");
  }

  if (action === "accept") {
    db.prepare("UPDATE friendships SET status = 'accepted', updated_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      friendshipId
    );
    return { otherUserId: row.requester_id, status: "accepted" };
  }

  db.prepare("DELETE FROM friendships WHERE id = ?").run(friendshipId);
  return { otherUserId: row.requester_id, status: "declined" };
}

export function removeFriendship(
  currentUserId: string,
  friendshipIdOrUserId: string
): { otherUserId: string } {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT * FROM friendships
       WHERE (id = ? AND (requester_id = ? OR addressee_id = ?))
          OR (requester_id = ? AND addressee_id = ?)
          OR (requester_id = ? AND addressee_id = ?)
       LIMIT 1`
    )
    .get(
      friendshipIdOrUserId,
      currentUserId,
      currentUserId,
      currentUserId,
      friendshipIdOrUserId,
      friendshipIdOrUserId,
      currentUserId
    ) as { id: string; requester_id: string; addressee_id: string } | undefined;

  if (!row) {
    throw new Error("找不到此好友關係");
  }

  const otherUserId = row.requester_id === currentUserId ? row.addressee_id : row.requester_id;
  db.prepare("DELETE FROM friendships WHERE id = ?").run(row.id);
  return { otherUserId };
}

export function listDirectMessages(
  currentUserId: string,
  friendUserId: string,
  limit = 100
): DirectMessage[] {
  if (!areUsersFriends(currentUserId, friendUserId)) {
    throw new Error("成為好友後即可開始私訊對話");
  }
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(300, Math.floor(limit)));
  const rows = db
    .prepare(
      `SELECT * FROM (
         SELECT *, rowid AS _rid FROM direct_messages
         WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)
         ORDER BY created_at DESC, rowid DESC
         LIMIT ?
       ) ORDER BY created_at ASC, _rid ASC`
    )
    .all(currentUserId, friendUserId, friendUserId, currentUserId, safeLimit) as Array<
    Record<string, unknown>
  >;

  return rows.map(rowToDirectMessage);
}

export function sendDirectMessage(
  currentUserId: string,
  friendUserId: string,
  rawBody: string
): DirectMessage {
  if (!areUsersFriends(currentUserId, friendUserId)) {
    throw new Error("成為好友後即可傳送私訊");
  }
  const body = rawBody.trim();
  if (!body) {
    throw new Error("請輸入訊息內容");
  }
  if (body.length > MAX_MESSAGE_LENGTH) {
    throw new Error(`單則訊息最多 ${MAX_MESSAGE_LENGTH} 字元`);
  }

  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  runInTransaction(db, () => {
    db.prepare(
      `INSERT INTO direct_messages (id, sender_id, recipient_id, body, read_at, created_at)
       VALUES (?, ?, ?, ?, NULL, ?)`
    ).run(id, currentUserId, friendUserId, body, now);

    db.prepare(
      `UPDATE friendships SET updated_at = ?
       WHERE status = 'accepted'
         AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))`
    ).run(now, currentUserId, friendUserId, friendUserId, currentUserId);
  });

  return {
    id,
    senderId: currentUserId,
    recipientId: friendUserId,
    body,
    readAt: null,
    createdAt: now,
  };
}

export function markConversationRead(currentUserId: string, friendUserId: string): number {
  const db = getDb();
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `UPDATE direct_messages
       SET read_at = ?
       WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL`
    )
    .run(now, friendUserId, currentUserId);
  return Number(result.changes ?? 0);
}
