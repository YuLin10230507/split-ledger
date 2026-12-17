import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deleteUserAccount, registerWithEmail, updateUserProfile } from "./auth";
import { formatMemberName } from "./constants";
import {
  createExpense,
  createGroup,
  getGroupDetailByIdOrCode,
  joinGroupByInvite,
  listGroupsForUser,
  updateMember,
} from "./repository";
import {
  areUsersFriends,
  getSocialOverview,
  listDirectMessages,
  markConversationRead,
  recallDirectMessage,
  removeFriendship,
  respondToFriendRequest,
  sendDirectMessage,
  sendFriendRequest,
  toggleDirectMessageReaction,
} from "./social";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "split-ledger-social-test-"));
const testDbPath = path.join(tmpDir, "test.db");

beforeAll(() => {
  process.env.DATABASE_PATH = testDbPath;
  const g = globalThis as unknown as { __splitLedgerDb?: { close?: () => void } };
  if (g.__splitLedgerDb?.close) {
    g.__splitLedgerDb.close();
  }
  delete g.__splitLedgerDb;
});

afterAll(() => {
  const g = globalThis as unknown as { __splitLedgerDb?: { close?: () => void } };
  if (g.__splitLedgerDb?.close) {
    g.__splitLedgerDb.close();
  }
  delete g.__splitLedgerDb;
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("per-user friendships and direct messaging", () => {
  it("isolates each user's friends list and supports request/accept/DM/read receipts", () => {
    const alice = registerWithEmail({
      email: "alice@example.com",
      password: "password123",
      displayName: "Alice",
      handle: "@alice",
    });
    const bob = registerWithEmail({
      email: "bob@example.com",
      password: "password123",
      displayName: "Bob",
      handle: "@bob",
    });
    const charlie = registerWithEmail({
      email: "charlie@example.com",
      password: "password123",
      displayName: "Charlie",
      handle: "@charlie",
    });

    // Cannot add self
    expect(() => sendFriendRequest(alice.id, "@alice")).toThrow(/自己/);
    // Unknown account fails cleanly
    expect(() => sendFriendRequest(alice.id, "@nobody")).toThrow(/找不到/);

    // Alice sends request to Bob by handle (without @ prefix also works)
    const req1 = sendFriendRequest(alice.id, "bob");
    expect(req1.status).toBe("pending");
    expect(req1.targetUserId).toBe(bob.id);

    // Duplicate outgoing request rejected
    expect(() => sendFriendRequest(alice.id, "@bob")).toThrow(/已送出/);

    // Verify per-user isolation:
    // Alice sees outgoing request to Bob, 0 friends
    const aliceView1 = getSocialOverview(alice.id);
    expect(aliceView1.friends).toHaveLength(0);
    expect(aliceView1.outgoingRequests).toHaveLength(1);
    expect(aliceView1.incomingRequests).toHaveLength(0);

    // Bob sees incoming request from Alice, 0 friends
    const bobView1 = getSocialOverview(bob.id);
    expect(bobView1.friends).toHaveLength(0);
    expect(bobView1.incomingRequests).toHaveLength(1);
    expect(bobView1.incomingRequests[0].userId).toBe(alice.id);

    // Charlie sees NOTHING of Alice or Bob
    const charlieView1 = getSocialOverview(charlie.id);
    expect(charlieView1.friends).toHaveLength(0);
    expect(charlieView1.incomingRequests).toHaveLength(0);
    expect(charlieView1.outgoingRequests).toHaveLength(0);

    // Non-friends cannot DM each other
    expect(() => sendDirectMessage(alice.id, bob.id, "Hi!")).toThrow(/成為好友/);

    // Bob accepts Alice's request
    const accepted = respondToFriendRequest(bob.id, req1.friendshipId, "accept");
    expect(accepted.status).toBe("accepted");
    expect(areUsersFriends(alice.id, bob.id)).toBe(true);
    expect(areUsersFriends(alice.id, charlie.id)).toBe(false);

    // Alice only sees Bob; Bob only sees Alice; Charlie still sees nobody!
    expect(getSocialOverview(alice.id).friends.map((f) => f.userId)).toEqual([bob.id]);
    expect(getSocialOverview(bob.id).friends.map((f) => f.userId)).toEqual([alice.id]);
    expect(getSocialOverview(charlie.id).friends).toHaveLength(0);

    // Mutual request auto-accept: Charlie requests Bob by email, then Bob requests Charlie
    const req2 = sendFriendRequest(charlie.id, "bob@example.com");
    expect(req2.status).toBe("pending");
    const autoAccept = sendFriendRequest(bob.id, "@charlie");
    expect(autoAccept.status).toBe("accepted");

    // Now Bob has [Alice, Charlie], Alice only has [Bob], Charlie only has [Bob]
    expect(getSocialOverview(bob.id).friends.map((f) => f.userId).sort()).toEqual(
      [alice.id, charlie.id].sort()
    );
    expect(getSocialOverview(alice.id).friends.map((f) => f.userId)).toEqual([bob.id]);
    expect(getSocialOverview(charlie.id).friends.map((f) => f.userId)).toEqual([bob.id]);

    // Live profile sync: Bob updates nickname & payment info -> Alice sees updated values immediately
    updateUserProfile(bob.id, {
      displayName: "阿寶",
      paymentNote: "玉山 (808) 1234-5678",
    });
    const aliceSeesBob = getSocialOverview(alice.id).friends[0];
    expect(aliceSeesBob.name).toBe("阿寶");
    expect(aliceSeesBob.paymentNote).toBe("玉山 (808) 1234-5678");

    // Direct messaging & unread count & read receipts
    const msg1 = sendDirectMessage(alice.id, bob.id, "今晚聚餐多少錢？");
    expect(msg1.readAt).toBeNull();

    const bobOverviewUnread = getSocialOverview(bob.id);
    expect(bobOverviewUnread.totalUnreadMessages).toBe(1);
    const aliceInBobList = bobOverviewUnread.friends.find((f) => f.userId === alice.id);
    expect(aliceInBobList?.unreadCount).toBe(1);
    expect(aliceInBobList?.lastMessage?.body).toBe("今晚聚餐多少錢？");

    // Bob reads conversation
    const marked = markConversationRead(bob.id, alice.id);
    expect(marked).toBe(1);
    expect(getSocialOverview(bob.id).totalUnreadMessages).toBe(0);

    // Alice sees readAt populated
    const thread = listDirectMessages(alice.id, bob.id);
    expect(thread).toHaveLength(1);
    expect(thread[0].readAt).not.toBeNull();

    // Charlie sends a newer message to Bob -> Charlie floats to top of Bob's chat list
    sendDirectMessage(charlie.id, bob.id, "我剛剛轉帳給你囉！");
    const bobSorted = getSocialOverview(bob.id);
    expect(bobSorted.friends[0].userId).toBe(charlie.id);
    expect(bobSorted.friends[0].unreadCount).toBe(1);

    // Unfriend removes friendship for both sides
    removeFriendship(alice.id, bob.id);
    expect(areUsersFriends(alice.id, bob.id)).toBe(false);
    expect(getSocialOverview(alice.id).friends).toHaveLength(0);
    expect(getSocialOverview(bob.id).friends.map((f) => f.userId)).toEqual([charlie.id]);

    // Deleting a user cascades cleanly without foreign key errors
    deleteUserAccount(charlie.id);
    expect(getSocialOverview(bob.id).friends).toHaveLength(0);
  });

  it("auto-links an unlinked group member when the friend registers afterward and preserves all expenses", () => {
    const owner = registerWithEmail({
      email: "owner@example.com",
      password: "password123",
      displayName: "小宇",
      handle: "@yulin",
    });

    const group = createGroup({
      name: "日常分帳",
      mode: "dining",
      baseCurrency: "TWD",
      memberNames: ["小宇"],
      members: [
        {
          name: owner.displayName,
          userId: owner.id,
          avatarUrl: owner.avatarUrl,
          avatarColor: owner.avatarColor,
        },
      ],
    });

    // Friend joins by nickname BEFORE registering an account
    const joined = joinGroupByInvite(group.shareCode, { name: "小花" });
    expect(joined.member.userId).toBeNull();

    // Owner adds an expense in the group
    createExpense(group.id, {
      title: "拉麵晚餐",
      category: "food",
      amount: 600,
      currency: "TWD",
      payerId: group.members[0].id,
      splitType: "equal",
      participantIds: joined.group.members.map((m) => m.id),
      expenseDate: "2026-12-11",
    });

    // Friend registers afterward with displayName "小花"
    const friendUser = registerWithEmail({
      email: "hua@example.com",
      password: "password123",
      displayName: "小花",
      handle: "@hua",
    });

    const detail = getGroupDetailByIdOrCode(group.id)!;
    const huaMember = detail.members.find((m) => m.name === "小花");
    expect(huaMember?.userId).toBe(friendUser.id);
    expect(detail.expenses).toHaveLength(1);
    expect(detail.expenses[0].title).toBe("拉麵晚餐");
  });

  it("shows '我' for the logged-in viewer and real nickname for the friend after claiming legacy '我'", () => {
    const yu = registerWithEmail({
      email: "yu@example.com",
      password: "password123",
      displayName: "yU",
      handle: "@yu_real",
    });
    const hsuan = registerWithEmail({
      email: "hsuan@example.com",
      password: "password123",
      displayName: "Hsuan",
      handle: "@hsuan_real",
    });

    // Simulate legacy group created with literal "我" before login, then Hsuan joined
    const group = createGroup({
      name: "兩人帳本",
      mode: "dining",
      baseCurrency: "TWD",
      memberNames: ["我"],
    });
    joinGroupByInvite(group.shareCode, {
      name: hsuan.displayName,
      userId: hsuan.id,
      avatarColor: hsuan.avatarColor,
    });

    // yU claims the legacy "我" member row
    const legacyMe = group.members[0];
    updateMember(group.id, legacyMe.id, {
      name: yu.displayName,
      userId: yu.id,
      avatarColor: yu.avatarColor,
      avatarUrl: yu.avatarUrl,
    });

    const detail = getGroupDetailByIdOrCode(group.id)!;
    // On yU's screen: 我 & Hsuan
    expect(detail.members.map((m) => formatMemberName(m, yu))).toEqual(["我", "Hsuan"]);
    // On Hsuan's screen: yU & 我
    expect(detail.members.map((m) => formatMemberName(m, hsuan))).toEqual(["yU", "我"]);

    // Verify per-user group scoping: outsider does not see yU & Hsuan's claimed group
    const outsider = registerWithEmail({
      email: "outsider@example.com",
      password: "password123",
      displayName: "小三",
      handle: "@outsider",
    });
    expect(listGroupsForUser(yu).some((g) => g.id === group.id)).toBe(true);
    expect(listGroupsForUser(hsuan).some((g) => g.id === group.id)).toBe(true);
    expect(listGroupsForUser(outsider).some((g) => g.id === group.id)).toBe(false);

    // Once outsider joins via invite link, they see the group too
    joinGroupByInvite(group.shareCode, {
      name: outsider.displayName,
      userId: outsider.id,
      avatarColor: outsider.avatarColor,
    });
    expect(listGroupsForUser(outsider).some((g) => g.id === group.id)).toBe(true);
  });

  it("supports photo messages, reply quotes, emoji reactions, and recalling messages", () => {
    const u1 = registerWithEmail({
      email: "chat1@example.com",
      password: "password123",
      displayName: "小霖",
      handle: "@lin_chat",
    });
    const u2 = registerWithEmail({
      email: "chat2@example.com",
      password: "password123",
      displayName: "小萱",
      handle: "@hsuan_chat",
    });

    const req = sendFriendRequest(u1.id, "@hsuan_chat");
    respondToFriendRequest(u2.id, req.friendshipId, "accept");

    const tinyPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

    // Rejects invalid image data URL
    expect(() =>
      sendDirectMessage(u1.id, u2.id, "", { imageUrl: "javascript:alert(1)" })
    ).toThrow(/不支援/);

    // Sends photo-only message
    const photoMsg = sendDirectMessage(u1.id, u2.id, "", { imageUrl: tinyPng });
    expect(photoMsg.imageUrl).toBe(tinyPng);
    expect(photoMsg.body).toBe("");
    expect(photoMsg.recalledAt).toBeNull();
    expect(getSocialOverview(u2.id).totalUnreadMessages).toBe(1);

    // Reply quoting the photo message
    const replyMsg = sendDirectMessage(u2.id, u1.id, "收據看到了！", {
      replyToId: photoMsg.id,
    });
    expect(replyMsg.replyToId).toBe(photoMsg.id);

    // Emoji reactions: add, switch, and toggle off
    const reacted1 = toggleDirectMessageReaction(u2.id, u1.id, photoMsg.id, "👍");
    expect(reacted1.reactions[u2.id]).toBe("👍");
    const reacted2 = toggleDirectMessageReaction(u2.id, u1.id, photoMsg.id, "❤️");
    expect(reacted2.reactions[u2.id]).toBe("❤️");
    const reacted3 = toggleDirectMessageReaction(u1.id, u2.id, photoMsg.id, "❤️");
    expect(reacted3.reactions).toEqual({ [u2.id]: "❤️", [u1.id]: "❤️" });
    const reacted4 = toggleDirectMessageReaction(u2.id, u1.id, photoMsg.id, "❤️");
    expect(reacted4.reactions).toEqual({ [u1.id]: "❤️" });

    // Non-sender cannot recall another user's message
    expect(() => recallDirectMessage(u2.id, u1.id, photoMsg.id)).toThrow(/權限/);

    // Sender recalls the photo message -> clears body, imageUrl, reactions, and unread count
    const recalled = recallDirectMessage(u1.id, u2.id, photoMsg.id);
    expect(recalled.recalledAt).not.toBeNull();
    expect(recalled.body).toBe("");
    expect(recalled.imageUrl).toBeNull();
    expect(recalled.reactions).toEqual({});

    // Unread count for u2 drops to 0 since the unread message was recalled
    expect(getSocialOverview(u2.id).totalUnreadMessages).toBe(0);

    // Cannot react to a recalled message
    expect(() => toggleDirectMessageReaction(u2.id, u1.id, photoMsg.id, "👍")).toThrow(/已收回/);

    // Thread preserves recalled record with wiped content
    const thread = listDirectMessages(u2.id, u1.id);
    expect(thread).toHaveLength(2);
    expect(thread[0].recalledAt).not.toBeNull();
    expect(thread[0].imageUrl).toBeNull();
    expect(thread[1].replyToId).toBe(photoMsg.id);
  });

  it("persists VAPID keys, push subscriptions, and notifies group members and friends accurately", async () => {
    const {
      countUnreadNotifications,
      countUserPushSubscriptions,
      getVapidKeys,
      listUserNotifications,
      markDmNotificationsRead,
      markNotificationsRead,
      notifyGroupMembers,
      notifyUser,
      removePushSubscription,
      savePushSubscription,
    } = await import("./notifications");

    const v1 = getVapidKeys();
    const v2 = getVapidKeys();
    expect(v1.publicKey).toBeTruthy();
    expect(v1.publicKey).toBe(v2.publicKey);
    expect(v1.privateKey).toBe(v2.privateKey);

    const a = registerWithEmail({
      email: "notif_a@example.com",
      password: "password123",
      displayName: "小安",
      handle: "@notif_a",
    });
    const b = registerWithEmail({
      email: "notif_b@example.com",
      password: "password123",
      displayName: "小平",
      handle: "@notif_b",
    });

    const grp = createGroup({
      name: "通知測試群",
      mode: "dining",
      baseCurrency: "TWD",
      memberNames: [a.displayName],
      members: [
        { name: a.displayName, userId: a.id, avatarColor: a.avatarColor, avatarUrl: a.avatarUrl },
      ],
    });
    joinGroupByInvite(grp.shareCode, {
      name: b.displayName,
      userId: b.id,
      avatarColor: b.avatarColor,
    });

    // Save & remove push subscription
    savePushSubscription(b.id, {
      endpoint: "https://web.push.apple.com/test-endpoint-1",
      keys: { p256dh: "p256dh_key", auth: "auth_key" },
    });
    expect(countUserPushSubscriptions(b.id)).toBe(1);

    // Group expense notifies B, does NOT notify actor A
    const created = notifyGroupMembers({
      groupId: grp.id,
      shareCode: grp.shareCode,
      actorUserId: a.id,
      type: "expense",
      title: "通知測試群 · 新支出",
      body: "小安 新增「火鍋」NT$1,200",
    });
    expect(created).toHaveLength(1);
    expect(countUnreadNotifications(a.id)).toBe(0);
    expect(countUnreadNotifications(b.id)).toBe(1);

    // DM notification cleared when reading DM thread
    notifyUser({
      userId: b.id,
      type: "dm",
      title: a.displayName,
      body: "轉帳給你囉",
      friendUserId: a.id,
      skipPush: true,
    });
    expect(countUnreadNotifications(b.id)).toBe(2);
    expect(markDmNotificationsRead(b.id, a.id)).toBe(1);
    expect(countUnreadNotifications(b.id)).toBe(1);

    // Mark remaining notifications read
    expect(markNotificationsRead(b.id)).toBe(1);
    expect(countUnreadNotifications(b.id)).toBe(0);
    expect(listUserNotifications(b.id)).toHaveLength(2);

    // Remove subscription
    expect(removePushSubscription(b.id, "https://web.push.apple.com/test-endpoint-1")).toBe(1);
    expect(countUserPushSubscriptions(b.id)).toBe(0);
  });
});
