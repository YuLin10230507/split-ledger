"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  Copy,
  CreditCard,
  Download,
  ImagePlus,
  MessageCircle,
  MoreHorizontal,
  Reply,
  RotateCcw,
  Search,
  Send,
  Undo2,
  UserMinus,
  UserPlus,
  X,
  ZoomIn,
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

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

/** Compress & resize a selected photo client-side so mobile uploads are crisp and fast */
function compressChatImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("請選擇圖片檔案"));
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("圖片格式不支援或無法讀取"));
    };
    img.onload = () => {
      try {
        const maxSide = 1280;
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.max(1, Math.round((height * maxSide) / width));
            width = maxSide;
          } else {
            width = Math.max(1, Math.round((width * maxSide) / height));
            height = maxSide;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("無法處理圖片"));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL("image/jpeg", 0.82);
        if (dataUrl.length > 1_800_000) {
          dataUrl = canvas.toDataURL("image/jpeg", 0.66);
        }
        if (dataUrl.length > 2_400_000) {
          reject(new Error("照片檔案過大，請選擇較小的圖片"));
          return;
        }
        resolve(dataUrl);
      } catch {
        reject(new Error("圖片壓縮失敗"));
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.src = objectUrl;
  });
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

function formatLastMessagePreview(msg: DirectMessage, currentUserId: string): string {
  const isMine = msg.senderId === currentUserId;
  if (msg.recalledAt) {
    return isMine ? "你已收回一則訊息" : "對方已收回一則訊息";
  }
  const prefix = isMine ? "你：" : "";
  if (msg.imageUrl && msg.body) {
    return `${prefix}[照片] ${msg.body}`;
  }
  if (msg.imageUrl) {
    return `${prefix}[照片]`;
  }
  return `${prefix}${msg.body}`;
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
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [processingImage, setProcessingImage] = useState(false);
  const [replyingTo, setReplyingTo] = useState<DirectMessage | null>(null);
  const [sendingMsg, setSendingMsg] = useState(false);
  const [confirmUnfriend, setConfirmUnfriend] = useState(false);

  const [actionMsgId, setActionMsgId] = useState<string | null>(null);
  const [confirmRecall, setConfirmRecall] = useState(false);
  const [recallingMsgId, setRecallingMsgId] = useState<string | null>(null);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeFriend: Friend | null = useMemo(() => {
    if (!selectedFriendUserId) return null;
    return social.friends.find((f) => f.userId === selectedFriendUserId) ?? null;
  }, [selectedFriendUserId, social.friends]);

  const activeFriendUserId = activeFriend?.userId ?? null;

  const messageById = useMemo(() => {
    const map = new Map<string, DirectMessage>();
    for (const m of messages) {
      map.set(m.id, m);
    }
    return map;
  }, [messages]);

  const activeActionMsg = useMemo(() => {
    if (!actionMsgId) return null;
    const found = messageById.get(actionMsgId) ?? null;
    if (!found || found.recalledAt) return null;
    return found;
  }, [actionMsgId, messageById]);

  const handleSelectFriend = useCallback((friendUserId: string | null) => {
    setSelectedFriendUserId(friendUserId);
    setConfirmUnfriend(false);
    setPendingImage(null);
    setReplyingTo(null);
    setActionMsgId(null);
    setConfirmRecall(false);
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

  const lastMessageId = messages.length > 0 ? messages[messages.length - 1].id : null;

  // Auto-scroll to bottom when opening a chat or receiving/sending a new message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [lastMessageId, activeFriendUserId]);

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

  const handlePickPhotoFile = async (file: File | undefined | null) => {
    if (!file) return;
    setProcessingImage(true);
    try {
      const dataUrl = await compressChatImageFile(file);
      setPendingImage(dataUrl);
      inputRef.current?.focus();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "無法處理此照片");
    } finally {
      setProcessingImage(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleInputPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void handlePickPhotoFile(file);
          return;
        }
      }
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeFriend || sendingMsg || processingImage) return;
    const text = draft.trim();
    const imageToSend = pendingImage;
    const replyTarget = replyingTo;
    if (!text && !imageToSend) return;

    setDraft("");
    setPendingImage(null);
    setReplyingTo(null);
    setSendingMsg(true);
    try {
      const res = await fetch(`/api/messages/${encodeURIComponent(activeFriend.userId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body: text,
          imageUrl: imageToSend,
          replyToId: replyTarget?.id ?? null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDraft(text);
        setPendingImage(imageToSend);
        setReplyingTo(replyTarget);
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
      setPendingImage(imageToSend);
      setReplyingTo(replyTarget);
      onToast("網路連線異常，訊息未送出");
    } finally {
      setSendingMsg(false);
    }
  };

  const handleRecallMessage = async (msg: DirectMessage) => {
    if (!activeFriend || recallingMsgId) return;
    setRecallingMsgId(msg.id);
    try {
      const res = await fetch(
        `/api/messages/${encodeURIComponent(activeFriend.userId)}/${encodeURIComponent(msg.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "收回訊息失敗");
        return;
      }
      if (data.message) {
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? data.message : m)));
      }
      setActionMsgId(null);
      setConfirmRecall(false);
      onToast("已收回訊息");
      await onRefreshSocial();
    } catch {
      onToast("網路連線異常，收回失敗");
    } finally {
      setRecallingMsgId(null);
    }
  };

  const handleToggleReaction = async (msg: DirectMessage, emoji: string) => {
    if (!activeFriend || !currentUser || msg.recalledAt) return;
    // Optimistic update
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msg.id) return m;
        const nextReactions = { ...(m.reactions ?? {}) };
        if (nextReactions[currentUser.id] === emoji) {
          delete nextReactions[currentUser.id];
        } else {
          nextReactions[currentUser.id] = emoji;
        }
        return { ...m, reactions: nextReactions };
      })
    );
    setActionMsgId(null);
    setConfirmRecall(false);

    try {
      const res = await fetch(
        `/api/messages/${encodeURIComponent(activeFriend.userId)}/${encodeURIComponent(msg.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "reaction", emoji }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "表情回應失敗");
        return;
      }
      if (data.message) {
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? data.message : m)));
      }
    } catch {
      onToast("網路連線異常，回應未同步");
    }
  };

  const handleCopyMessageText = async (msg: DirectMessage) => {
    if (!msg.body) return;
    try {
      await navigator.clipboard.writeText(msg.body);
      onToast("已複製訊息文字");
    } catch {
      onToast("無法存取剪貼簿");
    }
    setActionMsgId(null);
    setConfirmRecall(false);
  };

  const scrollToMessage = (messageId: string) => {
    const el = document.getElementById(`chat-msg-${messageId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMsgId(messageId);
    window.setTimeout(() => {
      setHighlightedMsgId((cur) => (cur === messageId ? null : cur));
    }, 1400);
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
          <div className="empty-state" style={{ padding: "48px 24px" }}>
            <MessageCircle size={36} color="var(--brand)" />
            <h3>登入開啟好友與私訊</h3>
            <button
              type="button"
              className="btn btn-primary"
              style={{ marginTop: 14 }}
              onClick={() => {
                onClose();
                onRequireAuth();
              }}
            >
              登入 / 註冊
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
                    placeholder="輸入 @ID 或 Email..."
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
                    {sendingRequest ? "..." : "邀請"}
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
                      等待確認（{social.outgoingRequests.length}）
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
                        placeholder="搜尋好友..."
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
                      <UserPlus size={26} color="var(--brand)" />
                      <h3 style={{ fontSize: 15 }}>尚無好友</h3>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ marginTop: 10 }}
                        onClick={() => setShowAddForm(true)}
                      >
                        <UserPlus size={14} />
                        加好友
                      </button>
                    </div>
                  ) : filteredFriends.length === 0 ? (
                    <div className="helper" style={{ textAlign: "center", padding: "24px 12px" }}>
                      找不到「{searchQuery}」
                    </div>
                  ) : (
                    filteredFriends.map((f) => {
                      const isSelected = f.userId === selectedFriendUserId;
                      const preview = f.lastMessage
                        ? formatLastMessagePreview(f.lastMessage, currentUser.id)
                        : f.handle;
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
                    <MessageCircle size={32} color="var(--ink-muted)" />
                    <h3 style={{ fontSize: 15 }}>選擇好友開始私訊</h3>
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
                        <span
                          style={{
                            flex: 1,
                            minWidth: 0,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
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
                            跟 {activeFriend.name} 打個招呼，或傳送收據照片討論分帳吧！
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
                          const msg = item.msg;
                          const isMine = msg.senderId === currentUser.id;
                          const isRecalled = Boolean(msg.recalledAt);

                          if (isRecalled) {
                            return (
                              <div
                                key={item.key}
                                id={`chat-msg-${msg.id}`}
                                className={`chat-bubble-row ${isMine ? "mine" : "theirs"}`}
                              >
                                <div className="chat-recalled-pill">
                                  <RotateCcw size={11} />
                                  <span>
                                    {isMine
                                      ? "你已收回一則訊息"
                                      : `${activeFriend.name} 已收回一則訊息`}
                                  </span>
                                </div>
                              </div>
                            );
                          }

                          const replyMsg = msg.replyToId ? messageById.get(msg.replyToId) ?? null : null;
                          const reactionEntries = Object.entries(msg.reactions ?? {});
                          const reactionCounts = new Map<string, { count: number; mine: boolean }>();
                          for (const [uid, emoji] of reactionEntries) {
                            const prev = reactionCounts.get(emoji) ?? { count: 0, mine: false };
                            prev.count += 1;
                            if (uid === currentUser.id) prev.mine = true;
                            reactionCounts.set(emoji, prev);
                          }

                          const openActions = () => {
                            setActionMsgId(msg.id);
                            setConfirmRecall(false);
                          };

                          return (
                            <div
                              key={item.key}
                              id={`chat-msg-${msg.id}`}
                              className={`chat-bubble-row ${isMine ? "mine" : "theirs"} ${
                                highlightedMsgId === msg.id ? "highlighted" : ""
                              }`}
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
                                <div className={`chat-bubble-line ${isMine ? "mine" : "theirs"}`}>
                                  <button
                                    type="button"
                                    className="chat-msg-more-btn"
                                    onClick={openActions}
                                    aria-label="訊息操作"
                                    title="回覆、表情或收回"
                                  >
                                    <MoreHorizontal size={15} />
                                  </button>

                                  <div
                                    className={`chat-bubble ${isMine ? "mine" : "theirs"} ${
                                      msg.imageUrl && !msg.body && !replyMsg ? "image-only" : ""
                                    }`}
                                    onClick={() => {
                                      // Tapping text bubble opens message action sheet
                                      if (!msg.imageUrl) {
                                        openActions();
                                      }
                                    }}
                                  >
                                    {/* Quoted reply preview */}
                                    {msg.replyToId && (
                                      <button
                                        type="button"
                                        className={`chat-quote-box ${isMine ? "mine" : "theirs"}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (replyMsg) scrollToMessage(replyMsg.id);
                                        }}
                                      >
                                        {replyMsg && !replyMsg.recalledAt && replyMsg.imageUrl && (
                                          // eslint-disable-next-line @next/next/no-img-element
                                          <img
                                            src={replyMsg.imageUrl}
                                            alt="回覆照片"
                                            className="chat-quote-thumb"
                                          />
                                        )}
                                        <div className="chat-quote-text-col">
                                          <span className="chat-quote-author">
                                            {replyMsg
                                              ? replyMsg.senderId === currentUser.id
                                                ? "你"
                                                : activeFriend.name
                                              : "原訊息"}
                                          </span>
                                          <span className="chat-quote-snippet">
                                            {!replyMsg || replyMsg.recalledAt
                                              ? "此訊息已收回"
                                              : replyMsg.body
                                                ? replyMsg.imageUrl
                                                  ? `[照片] ${replyMsg.body}`
                                                  : replyMsg.body
                                                : "[照片]"}
                                          </span>
                                        </div>
                                      </button>
                                    )}

                                    {/* Photo attachment */}
                                    {msg.imageUrl && (
                                      <button
                                        type="button"
                                        className="chat-photo-btn"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setLightboxImageUrl(msg.imageUrl);
                                        }}
                                        aria-label="檢視完整照片"
                                      >
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                          src={msg.imageUrl}
                                          alt="聊天照片"
                                          className="chat-photo-img"
                                          loading="lazy"
                                        />
                                      </button>
                                    )}

                                    {/* Text body */}
                                    {msg.body && (
                                      <div
                                        className="chat-bubble-text"
                                        onClick={(e) => {
                                          if (msg.imageUrl) {
                                            e.stopPropagation();
                                            openActions();
                                          }
                                        }}
                                      >
                                        {msg.body}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Reactions pills */}
                                {reactionCounts.size > 0 && (
                                  <div className={`chat-reactions-bar ${isMine ? "mine" : "theirs"}`}>
                                    {Array.from(reactionCounts.entries()).map(([emoji, info]) => (
                                      <button
                                        key={emoji}
                                        type="button"
                                        className={`chat-reaction-pill ${info.mine ? "mine" : ""}`}
                                        onClick={() => handleToggleReaction(msg, emoji)}
                                      >
                                        <span>{emoji}</span>
                                        {info.count > 1 && <span className="num">{info.count}</span>}
                                      </button>
                                    ))}
                                  </div>
                                )}

                                <div className="chat-meta num">
                                  {isMine && msg.readAt && <span>已讀</span>}
                                  <span>{formatClockTime(msg.createdAt)}</span>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                      <div ref={messagesEndRef} />
                    </div>

                    {/* Composer Area (Reply Banner + Pending Photo Preview + Input Row) */}
                    <div className="chat-composer-wrap">
                      {replyingTo && (
                        <div className="chat-reply-bar">
                          <Reply size={14} color="var(--brand)" style={{ flexShrink: 0 }} />
                          {replyingTo.imageUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={replyingTo.imageUrl}
                              alt="回覆照片縮圖"
                              className="chat-reply-thumb"
                            />
                          )}
                          <div className="chat-reply-info">
                            <span className="chat-reply-label">
                              回覆 {replyingTo.senderId === currentUser.id ? "自己" : activeFriend.name}
                            </span>
                            <span className="chat-reply-snippet">
                              {replyingTo.body
                                ? replyingTo.imageUrl
                                  ? `[照片] ${replyingTo.body}`
                                  : replyingTo.body
                                : "[照片]"}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            style={{ width: 28, height: 28 }}
                            onClick={() => setReplyingTo(null)}
                            aria-label="取消回覆"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      )}

                      {pendingImage && (
                        <div className="chat-attachment-bar">
                          <div className="chat-attachment-thumb-wrap">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={pendingImage}
                              alt="待傳送照片"
                              className="chat-attachment-thumb"
                            />
                            <button
                              type="button"
                              className="chat-attachment-remove"
                              onClick={() => setPendingImage(null)}
                              aria-label="移除照片"
                            >
                              <X size={12} />
                            </button>
                          </div>
                          <div className="helper" style={{ flex: 1 }}>
                            已選擇照片，可直接送出或加上文字說明
                          </div>
                        </div>
                      )}

                      <form className="chat-composer" onSubmit={handleSendMessage}>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          style={{ display: "none" }}
                          onChange={(e) => void handlePickPhotoFile(e.target.files?.[0])}
                        />
                        <button
                          type="button"
                          className="chat-attach-btn"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={processingImage || sendingMsg}
                          aria-label="傳送照片"
                          title="選擇照片傳送"
                        >
                          <ImagePlus size={19} />
                        </button>
                        <input
                          ref={inputRef}
                          className="input chat-composer-input"
                          placeholder={
                            pendingImage
                              ? "加上照片說明（選填）..."
                              : `傳送訊息給 ${activeFriend.name}...`
                          }
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          onPaste={handleInputPaste}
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
                          disabled={sendingMsg || processingImage || (!draft.trim() && !pendingImage)}
                          aria-label="傳送訊息"
                        >
                          <Send size={16} />
                        </button>
                      </form>
                    </div>
                  </>
                )}
              </div>
            </div>
          </>
        )}

        {/* iOS Message Action Sheet */}
        {activeActionMsg && currentUser && activeFriend && (
          <div
            className="chat-action-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setActionMsgId(null);
                setConfirmRecall(false);
              }
            }}
          >
            <div className="chat-action-sheet" role="menu" aria-label="訊息操作選單">
              {/* Quick Emoji Reactions */}
              <div className="chat-emoji-picker-row">
                {QUICK_REACTIONS.map((emoji) => {
                  const isActive = activeActionMsg.reactions?.[currentUser.id] === emoji;
                  return (
                    <button
                      key={emoji}
                      type="button"
                      className={`chat-emoji-choice ${isActive ? "active" : ""}`}
                      onClick={() => handleToggleReaction(activeActionMsg, emoji)}
                      aria-label={`回應 ${emoji}`}
                    >
                      {emoji}
                    </button>
                  );
                })}
              </div>

              {/* Preview snippet */}
              <div className="chat-action-preview">
                {activeActionMsg.imageUrl && !activeActionMsg.body
                  ? "[照片]"
                  : activeActionMsg.imageUrl
                    ? `[照片] ${activeActionMsg.body}`
                    : activeActionMsg.body}
              </div>

              {/* Action buttons */}
              <div className="chat-action-list">
                <button
                  type="button"
                  className="chat-action-btn"
                  onClick={() => {
                    setReplyingTo(activeActionMsg);
                    setActionMsgId(null);
                    setConfirmRecall(false);
                    window.setTimeout(() => inputRef.current?.focus(), 60);
                  }}
                >
                  <Reply size={16} />
                  <span>回覆訊息</span>
                </button>

                {activeActionMsg.body && (
                  <button
                    type="button"
                    className="chat-action-btn"
                    onClick={() => handleCopyMessageText(activeActionMsg)}
                  >
                    <Copy size={16} />
                    <span>複製文字</span>
                  </button>
                )}

                {activeActionMsg.imageUrl && (
                  <button
                    type="button"
                    className="chat-action-btn"
                    onClick={() => {
                      const imgUrl = activeActionMsg.imageUrl;
                      setActionMsgId(null);
                      setConfirmRecall(false);
                      setLightboxImageUrl(imgUrl);
                    }}
                  >
                    <ZoomIn size={16} />
                    <span>檢視原圖</span>
                  </button>
                )}

                {activeActionMsg.senderId === currentUser.id && (
                  confirmRecall ? (
                    <button
                      type="button"
                      className="chat-action-btn danger confirm"
                      disabled={recallingMsgId === activeActionMsg.id}
                      onClick={() => handleRecallMessage(activeActionMsg)}
                    >
                      <Undo2 size={16} />
                      <span>
                        {recallingMsgId === activeActionMsg.id
                          ? "收回中..."
                          : "確認收回（雙方對話都會移除）"}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="chat-action-btn danger"
                      onClick={() => setConfirmRecall(true)}
                    >
                      <Undo2 size={16} />
                      <span>收回訊息</span>
                    </button>
                  )
                )}
              </div>

              <button
                type="button"
                className="chat-action-cancel"
                onClick={() => {
                  setActionMsgId(null);
                  setConfirmRecall(false);
                }}
              >
                取消
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Full-Screen Photo Lightbox */}
      {lightboxImageUrl && (
        <div
          className="chat-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="照片檢視"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxImageUrl(null);
          }}
        >
          <div className="chat-lightbox-bar">
            <a
              href={lightboxImageUrl}
              download="splitledger-photo.jpg"
              className="chat-lightbox-btn"
              aria-label="下載照片"
              title="下載照片"
            >
              <Download size={18} />
              <span>儲存</span>
            </a>
            <button
              type="button"
              className="chat-lightbox-btn"
              onClick={() => setLightboxImageUrl(null)}
              aria-label="關閉預覽"
            >
              <X size={20} />
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxImageUrl}
            alt="完整照片預覽"
            className="chat-lightbox-img"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
