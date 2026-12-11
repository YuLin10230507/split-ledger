"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  Copy,
  CreditCard,
  MessageCircle,
  Search,
  Send,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import type { DirectMessage, Friend, SocialOverview, UserProfile } from "@/lib/types";

interface FriendsChatModalProps {
  currentUser: UserProfile | null;
  social: SocialOverview;
  initialFriendUserId?: string | null;
  realtimeTick: number;
  onSocialUpdated: (next: SocialOverview) => void;
  onRefreshSocial: () => Promise<void>;
  onRequireAuth: () => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}

function formatClockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("zh-TW", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatListTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return formatClockTime(iso);

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();
  if (isYesterday) return "昨天";

  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function formatDateDivider(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return "今天";

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();
  if (isYesterday) return "昨天";

  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function AvatarBadge({
  name,
  avatarUrl,
  avatarColor,
  size = "md",
}: {
  name: string;
  avatarUrl: string | null;
  avatarColor: string;
  size?: "sm" | "md" | "lg";
}) {
  const px = size === "sm" ? 26 : size === "lg" ? 40 : 34;
  return (
    <span
      className="avatar"
      style={{
        width: px,
        height: px,
        background: avatarColor,
        fontSize: size === "sm" ? 11 : size === "lg" ? 15 : 13,
        overflow: "hidden",
      }}
    >
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl}
          alt={name}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        name.slice(0, 1)
      )}
    </span>
  );
}

export function FriendsChatModal({
  currentUser,
  social,
  initialFriendUserId,
  realtimeTick,
  onSocialUpdated,
  onRefreshSocial,
  onRequireAuth,
  onClose,
  onToast,
}: FriendsChatModalProps) {
  const [selectedFriendUserId, setSelectedFriendUserId] = useState<string | null>(
    initialFriendUserId ?? null
  );
  const [showAddForm, setShowAddForm] = useState(false);
  const [addQuery, setAddQuery] = useState("");
  const [addError, setAddError] = useState("");
  const [sendingRequest, setSendingRequest] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draft, setDraft] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);
  const [confirmUnfriend, setConfirmUnfriend] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const activeFriend: Friend | null = useMemo(() => {
    if (!selectedFriendUserId) return null;
    return social.friends.find((f) => f.userId === selectedFriendUserId) ?? null;
  }, [selectedFriendUserId, social.friends]);

  const activeFriendUserId = activeFriend?.userId ?? null;

  const handleSelectFriend = useCallback((friendUserId: string | null) => {
    setSelectedFriendUserId(friendUserId);
    setConfirmUnfriend(false);
    if (!friendUserId) {
      setMessages([]);
    }
  }, []);

  // Load messages when selecting a friend or when a realtime social event arrives
  useEffect(() => {
    if (!currentUser || !activeFriendUserId) {
      return;
    }
    let cancelled = false;
    const isInitialLoad = realtimeTick === 0;

    (async () => {
      if (isInitialLoad) setLoadingMessages(true);
      try {
        const res = await fetch(`/api/messages/${encodeURIComponent(activeFriendUserId)}`, {
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data.messages)) {
          setMessages(data.messages);
        }
        if (!cancelled) {
          await onRefreshSocial();
        }
      } finally {
        if (!cancelled && isInitialLoad) setLoadingMessages(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentUser, activeFriendUserId, realtimeTick, onRefreshSocial]);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeFriendUserId]);

  const handleCopyMyHandle = async () => {
    if (!currentUser) return;
    try {
      await navigator.clipboard.writeText(currentUser.handle);
      onToast(`已複製你的好友 ID：${currentUser.handle}`);
    } catch {
      onToast(`你的好友 ID：${currentUser.handle}`);
    }
  };

  const handleSendFriendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addQuery.trim()) return;
    setAddError("");
    setSendingRequest(true);
    try {
      const res = await fetch("/api/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: addQuery.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAddError(data.error || "送出好友邀請失敗");
        return;
      }
      onSocialUpdated({
        friends: data.friends ?? [],
        incomingRequests: data.incomingRequests ?? [],
        outgoingRequests: data.outgoingRequests ?? [],
        totalUnreadMessages: data.totalUnreadMessages ?? 0,
        totalPendingRequests: data.totalPendingRequests ?? 0,
      });
      setAddQuery("");
      setShowAddForm(false);
      if (data.result?.status === "accepted") {
        onToast(`已與 ${data.result.targetName} 成為好友！`);
        handleSelectFriend(data.result.targetUserId);
      } else {
        onToast(`已送出好友邀請給 ${data.result?.targetName ?? ""}`);
      }
    } catch {
      setAddError("網路連線異常，請重試");
    } finally {
      setSendingRequest(false);
    }
  };

  const handleRespondRequest = async (friendshipId: string, action: "accept" | "decline") => {
    const res = await fetch("/api/friends", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ friendshipId, action }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "操作失敗");
      return;
    }
    onSocialUpdated({
      friends: data.friends ?? [],
      incomingRequests: data.incomingRequests ?? [],
      outgoingRequests: data.outgoingRequests ?? [],
      totalUnreadMessages: data.totalUnreadMessages ?? 0,
      totalPendingRequests: data.totalPendingRequests ?? 0,
    });
    onToast(action === "accept" ? "已接受好友邀請，現在可以開始私訊！" : "已婉拒好友邀請");
  };

  const handleRemoveFriendship = async (friendshipId: string, label: string) => {
    const res = await fetch(`/api/friends?id=${encodeURIComponent(friendshipId)}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "移除失敗");
      return;
    }
    onSocialUpdated({
      friends: data.friends ?? [],
      incomingRequests: data.incomingRequests ?? [],
      outgoingRequests: data.outgoingRequests ?? [],
      totalUnreadMessages: data.totalUnreadMessages ?? 0,
      totalPendingRequests: data.totalPendingRequests ?? 0,
    });
    setConfirmUnfriend(false);
    onToast(label);
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeFriend || !draft.trim() || sendingMsg) return;
    const text = draft.trim();
    setDraft("");
    setSendingMsg(true);
    try {
      const res = await fetch(`/api/messages/${encodeURIComponent(activeFriend.userId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: text }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDraft(text);
        onToast(data.error || "傳送失敗");
        return;
      }
      if (data.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
        );
      }
      await onRefreshSocial();
      inputRef.current?.focus();
    } catch {
      setDraft(text);
      onToast("網路連線異常，訊息未送出");
    } finally {
      setSendingMsg(false);
    }
  };

  const filteredFriends = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return social.friends;
    return social.friends.filter(
      (f) => f.name.toLowerCase().includes(q) || f.handle.toLowerCase().includes(q)
    );
  }, [searchQuery, social.friends]);

  // Group messages with date dividers
  const messageItems = useMemo(() => {
    const items: Array<
      { kind: "date"; key: string; label: string } | { kind: "msg"; key: string; msg: DirectMessage }
    > = [];
    let lastDateKey = "";
    for (const msg of messages) {
      const dateKey = msg.createdAt.slice(0, 10);
      if (dateKey !== lastDateKey) {
        lastDateKey = dateKey;
        items.push({ kind: "date", key: `d-${dateKey}`, label: formatDateDivider(msg.createdAt) });
      }
      items.push({ kind: "msg", key: msg.id, msg });
    }
    return items;
  }, [messages]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="friends-chat-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`modal-panel chat-modal ${activeFriend ? "has-active-chat" : ""}`}>
        <div className="sheet-grabber" />

        {/* Top Modal Header */}
        <div className="modal-header chat-modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <h2 id="friends-chat-title" style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <MessageCircle size={18} color="var(--brand)" />
              好友與私訊
            </h2>
            {currentUser && (
              <button
                type="button"
                className="pill num"
                onClick={handleCopyMyHandle}
                title="點擊複製你的好友 ID"
                style={{ border: "none", gap: 4, cursor: "pointer" }}
              >
                <span>{currentUser.handle}</span>
                <Copy size={11} />
              </button>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {currentUser && (
              <button
                type="button"
                className={`btn btn-sm ${showAddForm ? "btn-primary" : "btn-secondary"}`}
                onClick={() => {
                  setShowAddForm((v) => !v);
                  setAddError("");
                }}
              >
                <UserPlus size={14} />
                加好友
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={onClose}
              aria-label="關閉"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Logged-out guard */}
        {!currentUser ? (
          <div className="empty-state" style={{ padding: "52px 24px" }}>
            <MessageCircle size={38} color="var(--brand)" />
            <h3>登入後開啟專屬好友與私訊</h3>
            <p style={{ maxWidth: 320, margin: "6px auto 18px" }}>
              每位成員皆擁有獨立的個人好友名單與一對一私訊紀錄，並支援多裝置即時同步。
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onClose();
                onRequireAuth();
              }}
            >
              登入 / 註冊帳號
            </button>
          </div>
        ) : (
          <>
            {/* Expandable Add Friend Bar */}
            {showAddForm && (
              <form className="chat-add-bar" onSubmit={handleSendFriendRequest}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input
                    className="input"
                    style={{ minHeight: 38, fontSize: 14 }}
                    placeholder="輸入朋友的好友 ID（如 @ming）或註冊 Email..."
                    value={addQuery}
                    onChange={(e) => {
                      setAddQuery(e.target.value);
                      setAddError("");
                    }}
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={sendingRequest || !addQuery.trim()}
                  >
                    {sendingRequest ? "送出中..." : "送出邀請"}
                  </button>
                </div>
                {addError && (
                  <div className="error-banner" style={{ marginTop: 8, padding: "7px 10px" }}>
                    {addError}
                  </div>
                )}
              </form>
            )}

            {/* Main Two-Pane Chat Layout */}
            <div className="chat-split-body">
              {/* Left Pane: Requests + Friends List */}
              <div className="chat-list-pane">
                {/* Incoming Friend Requests */}
                {social.incomingRequests.length > 0 && (
                  <div className="chat-request-section">
                    <div className="chat-section-title">
                      好友邀請（{social.incomingRequests.length}）
                    </div>
                    {social.incomingRequests.map((req) => (
                      <div key={req.id} className="chat-request-row">
                        <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
                          <AvatarBadge
                            name={req.name}
                            avatarUrl={req.avatarUrl}
                            avatarColor={req.avatarColor}
                            size="sm"
                          />
                          <div style={{ minWidth: 0 }}>
                            <div className="chat-friend-name">{req.name}</div>
                            <div className="helper num">{req.handle}</div>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 5, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            style={{ minHeight: 30, padding: "4px 10px", fontSize: 12 }}
                            onClick={() => handleRespondRequest(req.id, "accept")}
                          >
                            <Check size={13} />
                            接受
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ minHeight: 30, padding: "4px 8px", fontSize: 12 }}
                            onClick={() => handleRespondRequest(req.id, "decline")}
                          >
                            婉拒
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Outgoing Pending Requests */}
                {social.outgoingRequests.length > 0 && (
                  <div className="chat-request-section muted">
                    <div className="chat-section-title">
                      等待對方確認（{social.outgoingRequests.length}）
                    </div>
                    {social.outgoingRequests.map((req) => (
                      <div key={req.id} className="chat-request-row">
                        <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
                          <AvatarBadge
                            name={req.name}
                            avatarUrl={req.avatarUrl}
                            avatarColor={req.avatarColor}
                            size="sm"
                          />
                          <div style={{ minWidth: 0 }}>
                            <div className="chat-friend-name">{req.name}</div>
                            <div className="helper num">{req.handle}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ minHeight: 28, padding: "3px 8px", fontSize: 12 }}
                          onClick={() => handleRemoveFriendship(req.id, `已取消對 ${req.name} 的邀請`)}
                        >
                          取消
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Friends Search */}
                {social.friends.length > 0 && (
                  <div style={{ padding: "10px 12px 6px" }}>
                    <div className="search-box" style={{ minWidth: 0 }}>
                      <Search size={14} />
                      <input
                        className="input"
                        style={{ minHeight: 36, fontSize: 13.5, paddingLeft: 32 }}
                        placeholder="搜尋好友或 @ID..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                {/* Friends Conversation List */}
                <div className="chat-friends-scroll">
                  {social.friends.length === 0 ? (
                    <div className="empty-state" style={{ padding: "36px 18px" }}>
                      <UserPlus size={28} color="var(--brand)" />
                      <h3 style={{ fontSize: 15 }}>還沒有好友</h3>
                      <p style={{ fontSize: 13, margin: "4px 0 14px" }}>
                        點擊右上角「加好友」輸入朋友的 @ID 或信箱，成為好友後就能私訊與快速邀請分帳。
                      </p>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setShowAddForm(true)}
                      >
                        <UserPlus size={14} />
                        立即新增好友
                      </button>
                    </div>
                  ) : filteredFriends.length === 0 ? (
                    <div className="helper" style={{ textAlign: "center", padding: "24px 12px" }}>
                      找不到符合「{searchQuery}」的好友
                    </div>
                  ) : (
                    filteredFriends.map((f) => {
                      const isSelected = f.userId === selectedFriendUserId;
                      const preview = f.lastMessage
                        ? `${f.lastMessage.senderId === currentUser.id ? "你：" : ""}${f.lastMessage.body}`
                        : `${f.handle} · 點擊開始私訊`;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          className={`chat-friend-item ${isSelected ? "active" : ""}`}
                          onClick={() => handleSelectFriend(f.userId)}
                        >
                          <AvatarBadge
                            name={f.name}
                            avatarUrl={f.avatarUrl}
                            avatarColor={f.avatarColor}
                            size="lg"
                          />
                          <div className="chat-friend-info">
                            <div className="chat-friend-top">
                              <span className="chat-friend-name">{f.name}</span>
                              {f.lastMessage && (
                                <span className="chat-friend-time num">
                                  {formatListTime(f.lastMessage.createdAt)}
                                </span>
                              )}
                            </div>
                            <div className="chat-friend-bottom">
                              <span className="chat-friend-preview">{preview}</span>
                              {f.unreadCount > 0 && (
                                <span className="chat-unread-badge num">
                                  {f.unreadCount > 99 ? "99+" : f.unreadCount}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Pane: Direct Message Thread */}
              <div className="chat-thread-pane">
                {!activeFriend ? (
                  <div className="empty-state" style={{ margin: "auto", padding: "40px 24px" }}>
                    <MessageCircle size={34} color="var(--ink-muted)" />
                    <h3 style={{ fontSize: 16 }}>選擇一位好友開始私訊</h3>
                    <p style={{ fontSize: 13, maxWidth: 260, margin: "4px auto 0" }}>
                      點擊左側好友即可一對一聊天、核對帳目或快速複製對方的收款資訊。
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Thread Header */}
                    <div className="chat-thread-header">
                      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon chat-mobile-back"
                          onClick={() => handleSelectFriend(null)}
                          aria-label="返回好友名單"
                        >
                          <ChevronLeft size={20} />
                        </button>
                        <AvatarBadge
                          name={activeFriend.name}
                          avatarUrl={activeFriend.avatarUrl}
                          avatarColor={activeFriend.avatarColor}
                          size="md"
                        />
                        <div style={{ minWidth: 0 }}>
                          <div className="chat-friend-name">{activeFriend.name}</div>
                          <div className="helper num">{activeFriend.handle}</div>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                        {activeFriend.paymentNote && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ minHeight: 30, padding: "4px 10px", fontSize: 12 }}
                            title={activeFriend.paymentNote}
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(activeFriend.paymentNote);
                                onToast(`已複製 ${activeFriend.name} 的收款資訊`);
                              } catch {
                                onToast(activeFriend.paymentNote);
                              }
                            }}
                          >
                            <CreditCard size={13} />
                            收款資訊
                          </button>
                        )}

                        {confirmUnfriend ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              style={{ minHeight: 30, padding: "4px 10px", fontSize: 12 }}
                              onClick={() =>
                                handleRemoveFriendship(
                                  activeFriend.id,
                                  `已移除好友 ${activeFriend.name}`
                                )
                              }
                            >
                              確認移除
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ minHeight: 30, padding: "4px 8px", fontSize: 12 }}
                              onClick={() => setConfirmUnfriend(false)}
                            >
                              取消
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            aria-label="移除好友"
                            title="移除好友"
                            style={{ color: "var(--ink-muted)" }}
                            onClick={() => setConfirmUnfriend(true)}
                          >
                            <UserMinus size={15} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Payment Info Banner if present */}
                    {activeFriend.paymentNote && (
                      <div className="chat-payment-strip">
                        <CreditCard size={13} color="var(--brand)" />
                        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          收款資訊：{activeFriend.paymentNote}
                        </span>
                      </div>
                    )}

                    {/* Messages Feed */}
                    <div className="chat-messages-scroll">
                      {loadingMessages && messages.length === 0 ? (
                        <div className="helper" style={{ textAlign: "center", margin: "auto" }}>
                          載入對話中...
                        </div>
                      ) : messageItems.length === 0 ? (
                        <div className="empty-state" style={{ margin: "auto", padding: "24px 16px" }}>
                          <p style={{ fontSize: 13.5, margin: 0 }}>
                            跟 {activeFriend.name} 打個招呼，或討論分帳細節吧！
                          </p>
                        </div>
                      ) : (
                        messageItems.map((item) => {
                          if (item.kind === "date") {
                            return (
                              <div key={item.key} className="chat-date-divider">
                                <span>{item.label}</span>
                              </div>
                            );
                          }
                          const isMine = item.msg.senderId === currentUser.id;
                          return (
                            <div
                              key={item.key}
                              className={`chat-bubble-row ${isMine ? "mine" : "theirs"}`}
                            >
                              {!isMine && (
                                <AvatarBadge
                                  name={activeFriend.name}
                                  avatarUrl={activeFriend.avatarUrl}
                                  avatarColor={activeFriend.avatarColor}
                                  size="sm"
                                />
                              )}
                              <div className={`chat-bubble-wrap ${isMine ? "mine" : "theirs"}`}>
                                <div className={`chat-bubble ${isMine ? "mine" : "theirs"}`}>
                                  {item.msg.body}
                                </div>
                                <div className="chat-meta num">
                                  {isMine && item.msg.readAt && <span>已讀</span>}
                                  <span>{formatClockTime(item.msg.createdAt)}</span>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                      <div ref={messagesEndRef} />
                    </div>

                    {/* Composer */}
                    <form className="chat-composer" onSubmit={handleSendMessage}>
                      <input
                        ref={inputRef}
                        className="input chat-composer-input"
                        placeholder={`傳送訊息給 ${activeFriend.name}...`}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (
                            e.key === "Enter" &&
                            !e.shiftKey &&
                            !e.nativeEvent.isComposing
                          ) {
                            e.preventDefault();
                            handleSendMessage();
                          }
                        }}
                        maxLength={2000}
                      />
                      <button
                        type="submit"
                        className="chat-send-btn"
                        disabled={sendingMsg || !draft.trim()}
                        aria-label="傳送訊息"
                      >
                        <Send size={16} />
                      </button>
                    </form>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
