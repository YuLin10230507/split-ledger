import crypto from "node:crypto";
import { getDb, runInTransaction } from "./db";
import type { DirectMessage, Friend, FriendRequest, SocialOverview } from "./types";

const MAX_MESSAGE_LENGTH = 2000;
const MAX_IMAGE_DATA_URL_LENGTH = 2_500_000;
const VALID_IMAGE_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

function parseReactionsJson(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "string") return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string" && v.trim()) {
        result[k] = v.trim();
      }
    }
    return result;
  } catch {
    return {};
  }
}

function rowToDirectMessage(row: Record<string, unknown>): DirectMessage {
  return {
    id: String(row.id),
    senderId: String(row.sender_id),
    recipientId: String(row.recipient_id),
    body: String(row.body ?? ""),
    imageUrl: row.image_url ? String(row.image_url) : null,
    replyToId: row.reply_to_id ? String(row.reply_to_id) : null,
    reactions: parseReactionsJson(row.reactions_json),
    recalledAt: row.recalled_at ? String(row.recalled_at) : null,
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
       WHERE recipient_id = ? AND read_at IS NULL AND recalled_at IS NULL
       GROUP BY sender_id`
    )
    .all(currentUserId) as Array<{ sender_id: string; cnt: number }>;

  const unreadByFriend = new Map<string, number>();
  for (const r of unreadRows) {
    unreadByFriend.set(String(r.sender_id), Number(r.cnt));
  }

  const lastMessageStmt = db.prepare(
    `SELECT
       id,
       sender_id,
       recipient_id,
       body,
       CASE WHEN image_url IS NOT NULL AND image_url != '' THEN '1' ELSE NULL END AS image_url,
       reply_to_id,
       reactions_json,
       recalled_at,
       read_at,
       created_at
     FROM direct_messages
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
  rawBody: string,
  options?: {
    imageUrl?: string | null;
    replyToId?: string | null;
  }
): DirectMessage {
  if (!areUsersFriends(currentUserId, friendUserId)) {
    throw new Error("成為好友後即可傳送私訊");
  }
  const body = rawBody.trim();
  const rawImage = typeof options?.imageUrl === "string" ? options.imageUrl.trim() : "";
  const imageUrl = rawImage || null;

  if (!body && !imageUrl) {
    throw new Error("請輸入訊息內容或選擇照片");
  }
  if (body.length > MAX_MESSAGE_LENGTH) {
    throw new Error(`單則訊息最多 ${MAX_MESSAGE_LENGTH} 字元`);
  }
  if (imageUrl) {
    if (imageUrl.length > MAX_IMAGE_DATA_URL_LENGTH) {
      throw new Error("照片檔案過大，請重新選擇或壓縮後再試");
    }
    if (!VALID_IMAGE_DATA_URL_RE.test(imageUrl)) {
      throw new Error("不支援的圖片格式，請使用 JPG、PNG、WebP 或 GIF");
    }
  }

  const db = getDb();
  let replyToId: string | null = null;
  if (options?.replyToId && options.replyToId.trim()) {
    const candidateId = options.replyToId.trim();
    const refRow = db
      .prepare(
        `SELECT id FROM direct_messages
         WHERE id = ?
           AND ((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))
         LIMIT 1`
      )
      .get(candidateId, currentUserId, friendUserId, friendUserId, currentUserId) as
      | { id: string }
      | undefined;
    if (refRow) {
      replyToId = refRow.id;
    }
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  runInTransaction(db, () => {
    db.prepare(
      `INSERT INTO direct_messages (
         id, sender_id, recipient_id, body, image_url, reply_to_id, reactions_json, recalled_at, read_at, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, '{}', NULL, NULL, ?)`
    ).run(id, currentUserId, friendUserId, body, imageUrl, replyToId, now);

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
    imageUrl,
    replyToId,
    reactions: {},
    recalledAt: null,
    readAt: null,
    createdAt: now,
  };
}

export function recallDirectMessage(
  currentUserId: string,
  friendUserId: string,
  messageId: string
): DirectMessage {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT * FROM direct_messages
       WHERE id = ? AND sender_id = ? AND recipient_id = ?
       LIMIT 1`
    )
    .get(messageId, currentUserId, friendUserId) as Record<string, unknown> | undefined;

  if (!row) {
    throw new Error("找不到此訊息，或你沒有權限收回");
  }

  if (row.recalled_at) {
    return rowToDirectMessage(row);
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE direct_messages
     SET body = '', image_url = NULL, reactions_json = '{}', recalled_at = ?
     WHERE id = ? AND sender_id = ?`
  ).run(now, messageId, currentUserId);

  const updated = db
    .prepare("SELECT * FROM direct_messages WHERE id = ?")
    .get(messageId) as Record<string, unknown>;
  return rowToDirectMessage(updated);
}

export function toggleDirectMessageReaction(
  currentUserId: string,
  friendUserId: string,
  messageId: string,
  rawEmoji: string
): DirectMessage {
  if (!areUsersFriends(currentUserId, friendUserId)) {
    throw new Error("成為好友後即可互動回應");
  }
  const emoji = rawEmoji.trim();
  if (!emoji || emoji.length > 8) {
    throw new Error("無效的表情符號");
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT * FROM direct_messages
       WHERE id = ?
         AND ((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))
       LIMIT 1`
    )
    .get(messageId, currentUserId, friendUserId, friendUserId, currentUserId) as
    | Record<string, unknown>
    | undefined;

  if (!row) {
    throw new Error("找不到此訊息");
  }
  if (row.recalled_at) {
    throw new Error("已收回的訊息無法加上表情回應");
  }

  const reactions = parseReactionsJson(row.reactions_json);
  if (reactions[currentUserId] === emoji) {
    delete reactions[currentUserId];
  } else {
    reactions[currentUserId] = emoji;
  }

  db.prepare("UPDATE direct_messages SET reactions_json = ? WHERE id = ?").run(
    JSON.stringify(reactions),
    messageId
  );

  const updated = db
    .prepare("SELECT * FROM direct_messages WHERE id = ?")
    .get(messageId) as Record<string, unknown>;
  return rowToDirectMessage(updated);
}

export function markConversationRead(currentUserId: string, friendUserId: string): number {
  const db = getDb();
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `UPDATE direct_messages
       SET read_at = ?
       WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL AND recalled_at IS NULL`
    )
    .run(now, friendUserId, currentUserId);
  return Number(result.changes ?? 0);
}
