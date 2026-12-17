"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  Check,
  ChevronDown,
  Edit3,
  MessageCircle,
  Plus,
  Receipt,
  Search,
  Settings,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import {
  CATEGORIES,
  formatMemberName,
  formatMoney,
  GROUP_MODES,
  isCurrentUserMember,
  SPLIT_TYPE_LABELS,
} from "@/lib/constants";
import type {
  AnalyticsSummary,
  AppNotification,
  Expense,
  ExpenseCategory,
  GroupDetail,
  GroupSummary,
  MemberBalance,
  SettlementTransfer,
  SocialOverview,
  UserProfile,
} from "@/lib/types";
import { AnalyticsPanel } from "./AnalyticsPanel";
import { ExpenseModal } from "./ExpenseModal";
import { FriendsChatModal } from "./FriendsChatModal";
import { GroupModal } from "./GroupModal";
import { NotificationsModal } from "./NotificationsModal";
import { ProfileModal } from "./ProfileModal";
import { RecurringPanel } from "./RecurringPanel";
import { SettingsPanel } from "./SettingsPanel";
import { applyThemeColor, loadSavedThemeColor } from "@/lib/themes";
import { SettlementPanel } from "./SettlementPanel";

const EMPTY_SOCIAL: SocialOverview = {
  friends: [],
  incomingRequests: [],
  outgoingRequests: [],
  totalUnreadMessages: 0,
  totalPendingRequests: 0,
};

export interface GroupPayload {
  group: GroupDetail;
  balances: MemberBalance[];
  settlements: SettlementTransfer[];
  analytics: AnalyticsSummary;
}

interface SplitLedgerAppProps {
  initialUser: UserProfile;
  initialGroups: GroupSummary[];
  initialPayload: GroupPayload | null;
}

type ActiveTab = "expenses" | "settlement" | "recurring" | "analytics" | "settings";

export function SplitLedgerApp({
  initialUser,
  initialGroups,
  initialPayload,
}: SplitLedgerAppProps) {
  const router = useRouter();
  const [groups, setGroups] = useState<GroupSummary[]>(initialGroups);
  const [payload, setPayload] = useState<GroupPayload | null>(initialPayload);
  const [activeTab, setActiveTab] = useState<ActiveTab>("expenses");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Modals & inline confirmation
  const [currentUser, setCurrentUser] = useState<UserProfile>(initialUser);
  const [social, setSocial] = useState<SocialOverview>(EMPTY_SOCIAL);
  const [showFriendsModal, setShowFriendsModal] = useState(false);
  const [chatTargetUserId, setChatTargetUserId] = useState<string | null>(null);
  const [socialRealtimeTick, setSocialRealtimeTick] = useState(0);
  const showFriendsModalRef = useRef(false);

  // Notifications & Web Push
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState("");
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);

  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [joiningInvite, setJoiningInvite] = useState(false);
  const [claimingLegacyId, setClaimingLegacyId] = useState<string | null>(null);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);

  // Ledger filters
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [payerFilter, setPayerFilter] = useState<string>("all");
  const [monthFilter, setMonthFilter] = useState<string>("all");

  // Join by share code
  const [joinCode, setJoinCode] = useState("");

  // Sync & Toast
  const [liveConnected, setLiveConnected] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    showFriendsModalRef.current = showFriendsModal;
  }, [showFriendsModal]);

  const refreshSocial = useCallback(async () => {
    try {
      const res = await fetch("/api/friends", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (!data.authenticated) {
        setSocial(EMPTY_SOCIAL);
        return;
      }
      setSocial({
        friends: data.friends ?? [],
        incomingRequests: data.incomingRequests ?? [],
        outgoingRequests: data.outgoingRequests ?? [],
        totalUnreadMessages: data.totalUnreadMessages ?? 0,
        totalPendingRequests: data.totalPendingRequests ?? 0,
      });
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      setUnreadNotificationCount(Number(data.unreadCount ?? 0));
      setPushEnabled(Boolean(data.pushEnabled));
      if (typeof data.vapidPublicKey === "string") {
        setVapidPublicKey(data.vapidPublicKey);
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const openFriendsChat = useCallback((friendUserId?: string | null) => {
    setChatTargetUserId(friendUserId ?? null);
    setShowFriendsModal(true);
    setSidebarOpen(false);
  }, []);

  useEffect(() => {
    applyThemeColor(currentUser.themeHex || loadSavedThemeColor());
  }, [currentUser.themeHex]);

  // Register Service Worker for Web Push & PWA integration
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
  }, []);

  // Load personal friends, notifications & subscribe to real-time social/notification SSE
  useEffect(() => {
    if (!currentUser) {
      return;
    }
    let cancelled = false;
    let hasConnectedOnce = false;

    fetch("/api/friends", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (!data.authenticated) {
          setSocial(EMPTY_SOCIAL);
          return;
        }
        setSocial({
          friends: data.friends ?? [],
          incomingRequests: data.incomingRequests ?? [],
          outgoingRequests: data.outgoingRequests ?? [],
          totalUnreadMessages: data.totalUnreadMessages ?? 0,
          totalPendingRequests: data.totalPendingRequests ?? 0,
        });
      })
      .catch(() => {});

    fetch("/api/notifications", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
        setUnreadNotificationCount(Number(data.unreadCount ?? 0));
        setPushEnabled(Boolean(data.pushEnabled));
        if (typeof data.vapidPublicKey === "string") {
          setVapidPublicKey(data.vapidPublicKey);
        }
      })
      .catch(() => {});

    const source = new EventSource("/api/social/events");
    source.addEventListener("connected", () => {
      if (hasConnectedOnce) {
        refreshSocial();
        refreshNotifications();
        setSocialRealtimeTick((t) => t + 1);
      }
      hasConnectedOnce = true;
    });

    source.addEventListener("social", (event) => {
      refreshSocial();
      refreshNotifications();
      setSocialRealtimeTick((t) => t + 1);
      try {
        const parsed = JSON.parse((event as MessageEvent).data);
        if (parsed.type === "notification" && parsed.meta?.title) {
          const notifType = String(parsed.meta.notificationType ?? "");
          if (notifType === "dm" && showFriendsModalRef.current) {
            return;
          }
          const body = parsed.meta.body ? `：${parsed.meta.body}` : "";
          showToast(`${parsed.meta.title}${body}`);
        }
      } catch {
        // Ignore parse errors
      }
    });

    return () => {
      cancelled = true;
      source.close();
    };
  }, [currentUser, refreshNotifications, refreshSocial, showToast]);

  const activeSocial = currentUser ? social : EMPTY_SOCIAL;
  const socialBadgeCount = activeSocial.totalUnreadMessages + activeSocial.totalPendingRequests;
  const appBadgeCount = Math.max(unreadNotificationCount, socialBadgeCount);

  // Sync iOS PWA / Desktop Home Screen red badge count
  useEffect(() => {
    const nav = navigator as Navigator & {
      setAppBadge?: (count?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (typeof nav.setAppBadge === "function") {
      if (appBadgeCount > 0) {
        nav.setAppBadge(appBadgeCount).catch(() => {});
      } else if (typeof nav.clearAppBadge === "function") {
        nav.clearAppBadge().catch(() => {});
      }
    }
  }, [appBadgeCount]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  const refreshGroupList = useCallback(async () => {
    try {
      const res = await fetch("/api/groups", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setGroups(data.groups ?? []);
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const loadGroup = useCallback(
    async (idOrCode: string, updateUrl = true) => {
      try {
        const res = await fetch(`/api/groups/${encodeURIComponent(idOrCode)}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          if (updateUrl) {
            const err = await res.json().catch(() => ({}));
            showToast(err.error || "找不到該分帳群組");
          }
          return false;
        }
        const data: GroupPayload = await res.json();
        setPayload(data);
        if (updateUrl) {
          setCategoryFilter("all");
          setPayerFilter("all");
          setMonthFilter("all");
          setSearchQuery("");
          setSidebarOpen(false);
          if (typeof window !== "undefined") {
            window.history.replaceState(null, "", `/g/${data.group.shareCode}`);
          }
        }
        return true;
      } catch {
        return false;
      }
    },
    [showToast]
  );

  const activeGroupId = payload?.group.id;

  const syncAll = useCallback(() => {
    refreshGroupList();
    if (activeGroupId) {
      loadGroup(activeGroupId, false);
    }
    if (currentUser) {
      refreshSocial();
      refreshNotifications();
      if (showFriendsModalRef.current) {
        setSocialRealtimeTick((t) => t + 1);
      }
    }
  }, [activeGroupId, currentUser, loadGroup, refreshGroupList, refreshNotifications, refreshSocial]);

  // Live SSE real-time collaboration subscription + reconnect refetch
  useEffect(() => {
    if (!activeGroupId) {
      return;
    }

    let hasConnectedOnce = false;
    const source = new EventSource(`/api/groups/${activeGroupId}/events`);
    source.addEventListener("connected", () => {
      setLiveConnected(true);
      if (hasConnectedOnce) {
        loadGroup(activeGroupId, false);
        refreshGroupList();
      }
      hasConnectedOnce = true;
    });
    source.addEventListener("sync", () => {
      loadGroup(activeGroupId, false);
      refreshGroupList();
    });
    source.onerror = () => {
      setLiveConnected(false);
    };

    return () => {
      source.close();
      setLiveConnected(false);
    };
  }, [activeGroupId, loadGroup, refreshGroupList]);

  // Refetch on iOS PWA resume / tab focus + 15s lightweight fallback sync
  useEffect(() => {
    const onVisibleOrFocus = () => {
      if (document.visibilityState === "visible") {
        syncAll();
      }
    };
    document.addEventListener("visibilitychange", onVisibleOrFocus);
    window.addEventListener("focus", onVisibleOrFocus);

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        syncAll();
      }
    }, 15000);

    return () => {
      document.removeEventListener("visibilitychange", onVisibleOrFocus);
      window.removeEventListener("focus", onVisibleOrFocus);
      clearInterval(interval);
    };
  }, [syncAll]);

  const handlePayloadUpdated = useCallback(
    (next: unknown) => {
      if (next && typeof next === "object" && "group" in next) {
        setPayload(next as GroupPayload);
        refreshGroupList();
      }
    },
    [refreshGroupList]
  );

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    try {
      const res = await fetch(`/api/groups/${encodeURIComponent(code)}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "找不到該分帳群組");
        return;
      }
      handlePayloadUpdated(data);
      setJoinCode("");
      setSidebarOpen(false);
      if (typeof window !== "undefined" && data.group?.shareCode) {
        window.history.replaceState(null, "", `/g/${data.group.shareCode}`);
      }
      showToast(`已加入「${data.group?.name ?? code}」`);
    } catch {
      showToast("網路連線異常，請重試");
    }
  };

  const handleDeleteExpense = async (expense: Expense) => {
    if (!payload) return;
    const res = await fetch(`/api/groups/${payload.group.id}/expenses/${expense.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      const data = await res.json();
      setConfirmingDeleteId(null);
      handlePayloadUpdated(data);
      showToast("已刪除帳目");
    }
  };

  const shareUrl = useMemo(() => {
    if (!payload) return "";
    if (typeof window !== "undefined") {
      return `${window.location.origin}/g/${payload.group.shareCode}`;
    }
    return `/g/${payload.group.shareCode}`;
  }, [payload]);

  const copyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("已複製多人協作連結，傳給夥伴即可一起記帳！");
    } catch {
      showToast(`協作代碼：${payload?.group.shareCode}`);
    }
  };

  const availableMonths = useMemo(() => {
    if (!payload) return [];
    const set = new Set(payload.group.expenses.map((e) => e.expenseDate.slice(0, 7)));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [payload]);

  const filteredExpenses = useMemo(() => {
    if (!payload) return [];
    const q = searchQuery.trim().toLowerCase();
    return payload.group.expenses.filter((exp) => {
      if (categoryFilter !== "all") {
        if (categoryFilter === "settlement") {
          if (!exp.isSettlement) return false;
        } else if (exp.isSettlement || exp.category !== categoryFilter) {
          return false;
        }
      }
      if (payerFilter !== "all" && exp.payerId !== payerFilter) return false;
      if (monthFilter !== "all" && !exp.expenseDate.startsWith(monthFilter)) return false;
      if (q) {
        const matchTitle = exp.title.toLowerCase().includes(q);
        const matchNote = exp.note.toLowerCase().includes(q);
        const matchItems = exp.items.some((i) => i.name.toLowerCase().includes(q));
        if (!matchTitle && !matchNote && !matchItems) return false;
      }
      return true;
    });
  }, [categoryFilter, monthFilter, payload, payerFilter, searchQuery]);

  const expensesByDate = useMemo(() => {
    const map = new Map<string, Expense[]>();
    for (const exp of filteredExpenses) {
      const list = map.get(exp.expenseDate) ?? [];
      list.push(exp);
      map.set(exp.expenseDate, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => b.localeCompare(a));
  }, [filteredExpenses]);

  const memberMap = useMemo(() => {
    if (!payload) return new Map();
    return new Map(payload.group.members.map((m) => [m.id, m]));
  }, [payload]);

  const group = payload?.group ?? null;

  return (
    <>
      {/* iOS Translucent Navigation Bar (mobile) */}
      <div className="ios-navbar">
        <button
          type="button"
          className="ios-group-switcher"
          onClick={() => setSidebarOpen(true)}
          aria-label="切換分帳群組"
        >
          <span className="ios-group-switcher-label">{group ? group.name : "選擇群組"}</span>
          {groups.length > 1 && (
            <span className="pill num" style={{ padding: "1px 6px", fontSize: 11, flexShrink: 0 }}>
              {groups.length}
            </span>
          )}
          <ChevronDown size={15} style={{ flexShrink: 0 }} />
        </button>
        <div className="ios-nav-actions">
          <button
            id="ios-nav-notifications-btn"
            type="button"
            className="ios-circle-btn"
            onClick={() => {
              void refreshNotifications();
              setShowNotificationsModal(true);
            }}
            aria-label="通知"
            style={{ position: "relative" }}
          >
            <Bell size={17} />
            {unreadNotificationCount > 0 && (
              <span className="ios-circle-badge num">
                {unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}
              </span>
            )}
          </button>
          <button
            type="button"
            className="ios-circle-btn"
            onClick={() => openFriendsChat()}
            aria-label="好友與私訊"
            style={{ position: "relative" }}
          >
            <MessageCircle size={17} />
            {socialBadgeCount > 0 && (
              <span className="ios-circle-badge num">
                {socialBadgeCount > 99 ? "99+" : socialBadgeCount}
              </span>
            )}
          </button>
          <button
            type="button"
            className="ios-circle-btn"
            onClick={() => setShowProfileModal(true)}
            aria-label="個人檔案"
            style={{ overflow: "hidden", padding: 0 }}
          >
            {currentUser.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={currentUser.avatarUrl} alt={currentUser.displayName} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : (
              <span style={{ fontWeight: 700, fontSize: 13 }}>{currentUser.displayName.slice(0, 1)}</span>
            )}
          </button>
          <button
            id="ios-nav-add-expense-btn"
            type="button"
            className="ios-circle-btn primary"
            onClick={() => {
              setEditingExpense(null);
              setShowExpenseModal(true);
            }}
            disabled={!group}
            aria-label="記一筆"
          >
            <Plus size={19} />
          </button>
        </div>
      </div>

      {sidebarOpen && <div className="sidebar-scrim" onClick={() => setSidebarOpen(false)} />}

      <div className="app-shell">
        {/* Left Navigation Rail (Desktop) / Bottom Sheet (iOS Mobile) */}
        <aside className={`sidebar ${sidebarOpen ? "open" : ""}`} aria-label="分帳群組列表">
          <div className="sheet-grabber" />
          <div className="brand-lockup">
            <div className="brand-mark">
              <BookOpen size={19} />
            </div>
            <div>
              <div className="brand-name">平帳 SplitLedger</div>
            </div>
            {sidebarOpen && (
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                style={{ marginLeft: "auto" }}
                onClick={() => setSidebarOpen(false)}
                aria-label="關閉選單"
              >
                <X size={18} />
              </button>
            )}
          </div>

          {/* Account / Profile Banner */}
          <button
            type="button"
            className="group-item"
            style={{
              background: "var(--bg-surface)",
              border: "0.5px solid var(--border)",
              marginBottom: 8,
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
            }}
            onClick={() => setShowProfileModal(true)}
          >
            <span
              className="avatar"
              style={{
                background: currentUser.avatarColor,
                color: "#fff",
                overflow: "hidden",
              }}
            >
              {currentUser.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={currentUser.avatarUrl} alt={currentUser.displayName} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                currentUser.displayName.slice(0, 1)
              )}
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="group-item-name">{currentUser.displayName}</div>
              <div style={{ fontSize: 12, color: "var(--ink-muted)" }} className="num">
                {currentUser.handle}
              </div>
            </div>
          </button>

          {/* Notifications Center Entry */}
          <button
            id="open-notifications-btn"
            type="button"
            className="group-item"
            style={{
              background: "var(--bg-surface)",
              border: "0.5px solid var(--border)",
              marginBottom: 8,
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
            }}
            onClick={() => {
              void refreshNotifications();
              setShowNotificationsModal(true);
              setSidebarOpen(false);
            }}
          >
            <span
              className="avatar"
              style={{
                background: pushEnabled ? "var(--positive-soft)" : "var(--brand-soft)",
                color: pushEnabled ? "var(--positive)" : "var(--brand)",
              }}
            >
              <Bell size={15} />
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="group-item-name">通知中心</div>
              <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                {pushEnabled ? "系統推播已開啟" : "點此開啟手機推播"}
              </div>
            </div>
            {unreadNotificationCount > 0 && (
              <span className="chat-unread-badge num">
                {unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}
              </span>
            )}
          </button>

          {/* Friends & Direct Messages Entry */}
          <button
            id="open-friends-chat-btn"
            type="button"
            className="group-item"
            style={{
              background: "var(--bg-surface)",
              border: "0.5px solid var(--border)",
              marginBottom: 12,
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
            }}
            onClick={() => openFriendsChat()}
          >
            <span
              className="avatar"
              style={{
                background: "var(--brand-soft)",
                color: "var(--brand)",
              }}
            >
              <MessageCircle size={15} />
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="group-item-name">好友與私訊</div>
              {currentUser && (
                <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                  {activeSocial.friends.length > 0
                    ? `${activeSocial.friends.length} 位好友`
                    : "加好友"}
                </div>
              )}
            </div>
            {socialBadgeCount > 0 && (
              <span className="chat-unread-badge num">
                {socialBadgeCount > 99 ? "99+" : socialBadgeCount}
              </span>
            )}
          </button>

          <div className="sidebar-actions">
            <button
              id="open-new-group-btn"
              type="button"
              className="btn btn-primary"
              style={{ width: "100%" }}
              onClick={() => setShowGroupModal(true)}
            >
              <Plus size={16} />
              新增群組
            </button>

            <form className="join-code-form" onSubmit={handleJoinByCode}>
              <input
                id="join-code-input"
                className="join-code-input num"
                placeholder="邀請代碼"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                maxLength={10}
              />
              <button type="submit" className="btn btn-secondary btn-sm">
                進入
              </button>
            </form>
          </div>

          <div className="sidebar-section-label">群組（{groups.length}）</div>

          <nav className="group-list">
            {groups.map((g) => {
              const isActive = g.id === group?.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  className={`group-item ${isActive ? "active" : ""}`}
                  onClick={() => loadGroup(g.id)}
                >
                  <div className="group-item-top">
                    <span className="group-item-name">{g.name}</span>
                    <span className="mode-chip">{GROUP_MODES[g.mode].shortLabel}</span>
                  </div>
                  <div className="group-item-meta">
                    <span>
                      {g.memberCount} 人 · {g.expenseCount} 筆
                    </span>
                    <span className="num">{formatMoney(g.totalSpentBase, g.baseCurrency)}</span>
                  </div>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Workspace */}
        <main className="main-workspace">
          {!group || !payload ? (
            <section className="surface" style={{ maxWidth: 460, margin: "28px auto" }}>
              <div className="empty-state" style={{ padding: "44px 24px" }}>
                <Receipt size={38} color="var(--brand)" />
                <h3 style={{ fontSize: 19 }}>開始分帳</h3>
                <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 300, margin: "18px auto 0" }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ width: "100%" }}
                    onClick={() => setShowGroupModal(true)}
                  >
                    <Plus size={16} />
                    新增群組
                  </button>
                  <form className="join-code-form" onSubmit={handleJoinByCode}>
                    <input
                      className="join-code-input num"
                      placeholder="輸入邀請代碼"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value)}
                      maxLength={10}
                    />
                    <button type="submit" className="btn btn-secondary btn-sm">
                      加入
                    </button>
                  </form>
                </div>
              </div>
            </section>
          ) : (
            <>
              {/* Header */}
              <header className="workspace-header">
                <div className="workspace-title-block">
                  <h1>{group.name}</h1>
                  <div className="workspace-meta-row">
                    <span>{group.members.length} 人</span>
                    <span>·</span>
                    <span>{group.baseCurrency}</span>
                    <button
                      type="button"
                      className="share-badge num"
                      onClick={() => setShowInviteModal(true)}
                      aria-label="邀請與分享"
                      style={{ cursor: "pointer" }}
                    >
                      <Share2 size={11} />
                      <span>#{group.shareCode}</span>
                    </button>
                    {liveConnected && (
                      <span className="sync-indicator" title="即時同步中">
                        <span className="sync-dot" />
                      </span>
                    )}
                  </div>
                  {group.description && (
                    <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--ink-muted)" }}>
                      {group.description}
                    </p>
                  )}
                </div>

                <div className="header-actions">
                  <button
                    id="share-group-btn"
                    type="button"
                    className="btn btn-secondary"
                    onClick={copyShareLink}
                  >
                    <Share2 size={15} />
                    分享
                  </button>
                  <button
                    id="add-expense-btn"
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setEditingExpense(null);
                      setShowExpenseModal(true);
                    }}
                  >
                    <Plus size={16} />
                    記一筆
                  </button>
                </div>
              </header>

              {/* One-tap claim banner for legacy unlinked '我' member */}
              {(() => {
                const hasSelf = group.members.some((m) => isCurrentUserMember(m, currentUser));
                const legacyMe = !hasSelf
                  ? group.members.find((m) => !m.userId && m.name.trim() === "我")
                  : null;
                if (!legacyMe) return null;
                return (
                  <div
                    className="preview-strip"
                    style={{
                      marginBottom: 14,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      border: "0.5px solid var(--brand)",
                      background: "var(--brand-soft)",
                    }}
                  >
                    <span style={{ fontSize: 13.5, fontWeight: 500, color: "var(--ink-primary)" }}>
                      群組裡的「我」是你的帳號（{currentUser.displayName}）嗎？
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={claimingLegacyId === legacyMe.id}
                      onClick={async () => {
                        setClaimingLegacyId(legacyMe.id);
                        try {
                          const res = await fetch(
                            `/api/groups/${group.id}/members/${legacyMe.id}`,
                            {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ claimSelf: true }),
                            }
                          );
                          const data = await res.json();
                          if (res.ok) {
                            handlePayloadUpdated(data);
                            showToast(`已綁定為 ${currentUser.displayName}`);
                          } else {
                            showToast(data.error || "綁定失敗");
                          }
                        } finally {
                          setClaimingLegacyId(null);
                        }
                      }}
                    >
                      {claimingLegacyId === legacyMe.id ? "綁定中..." : "這是我"}
                    </button>
                  </div>
                );
              })()}

              {/* KPI Strip (Clean 3-card summary) */}
              <section className="kpi-strip" aria-label="群組摘要">
                <div className="kpi-card">
                  <div className="kpi-label">總消費</div>
                  <div className="kpi-value num">
                    {formatMoney(payload.analytics.totalSpentBase, group.baseCurrency)}
                  </div>
                  <div className="kpi-sub">{payload.analytics.expenseCount} 筆</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">人均</div>
                  <div className="kpi-value num">
                    {formatMoney(payload.analytics.averagePerMemberBase, group.baseCurrency)}
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">待結算</div>
                  <div className="kpi-value num">
                    {payload.settlements.length === 0
                      ? "已結清"
                      : formatMoney(
                          payload.settlements.reduce((s, t) => s + t.amountBase, 0),
                          group.baseCurrency
                        )}
                  </div>
                  {payload.settlements.length > 0 && (
                    <div className="kpi-sub">{payload.settlements.length} 筆轉帳</div>
                  )}
                </div>
              </section>

              {/* Tab Navigation */}
              <nav className="tab-bar" aria-label="功能分頁">
                <button
                  id="tab-expenses"
                  type="button"
                  className={`tab-btn ${activeTab === "expenses" ? "active" : ""}`}
                  onClick={() => setActiveTab("expenses")}
                >
                  <Receipt size={16} />
                  明細
                  <span className="tab-count num">{group.expenses.length}</span>
                </button>
                <button
                  id="tab-settlement"
                  type="button"
                  className={`tab-btn ${activeTab === "settlement" ? "active" : ""}`}
                  onClick={() => setActiveTab("settlement")}
                >
                  <ArrowLeftRight size={16} />
                  結算
                  {payload.settlements.length > 0 && (
                    <span className="tab-count num">{payload.settlements.length}</span>
                  )}
                </button>
                <button
                  id="tab-recurring"
                  type="button"
                  className={`tab-btn ${activeTab === "recurring" ? "active" : ""}`}
                  onClick={() => setActiveTab("recurring")}
                >
                  <CalendarClock size={16} />
                  固定
                  {group.recurringRules.length > 0 && (
                    <span className="tab-count num">{group.recurringRules.length}</span>
                  )}
                </button>
                <button
                  id="tab-analytics"
                  type="button"
                  className={`tab-btn ${activeTab === "analytics" ? "active" : ""}`}
                  onClick={() => setActiveTab("analytics")}
                >
                  <BarChart3 size={16} />
                  統計
                </button>
                <button
                  id="tab-settings"
                  type="button"
                  className={`tab-btn ${activeTab === "settings" ? "active" : ""}`}
                  onClick={() => setActiveTab("settings")}
                >
                  <Settings size={16} />
                  設定
                </button>
              </nav>

              {/* Tab 1: Expenses Ledger */}
              {activeTab === "expenses" && (
                <div>
                  <div className="filter-bar">
                    <div className="search-box">
                      <Search size={15} />
                      <input
                        id="expense-search-input"
                        className="input"
                        placeholder="搜尋帳目..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                    </div>
                    <select
                      aria-label="篩選分類"
                      className="select filter-select"
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                    >
                      <option value="all">全部分類</option>
                      {(Object.keys(CATEGORIES) as ExpenseCategory[]).map((c) => (
                        <option key={c} value={c}>
                          {CATEGORIES[c].label}
                        </option>
                      ))}
                      <option value="settlement">還款</option>
                    </select>
                    <select
                      aria-label="篩選付款人"
                      className="select filter-select"
                      value={payerFilter}
                      onChange={(e) => setPayerFilter(e.target.value)}
                    >
                      <option value="all">全部付款人</option>
                      {group.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {formatMemberName(m, currentUser)}
                        </option>
                      ))}
                    </select>
                    {availableMonths.length > 1 && (
                      <select
                        aria-label="篩選月份"
                        className="select filter-select num"
                        value={monthFilter}
                        onChange={(e) => setMonthFilter(e.target.value)}
                      >
                        <option value="all">全部月份</option>
                        {availableMonths.map((ym) => (
                          <option key={ym} value={ym}>
                            {ym}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <section className="surface" style={{ overflow: "hidden" }}>
                    {expensesByDate.length === 0 ? (
                      <div className="empty-state">
                        <Receipt size={34} />
                        <h3>尚無帳目</h3>
                        <p style={{ margin: "4px 0 0", fontSize: 13 }}>點「記一筆」開始記錄</p>
                      </div>
                    ) : (
                      expensesByDate.map(([date, list]) => {
                        const dayTotal = list
                          .filter((e) => !e.isSettlement)
                          .reduce((s, e) => s + e.baseAmount, 0);
                        return (
                          <div key={date}>
                            <div className="date-group-header">
                              <span className="num">{date}</span>
                              <span className="num">
                                {formatMoney(dayTotal, group.baseCurrency)}
                              </span>
                            </div>
                            {list.map((exp) => {
                              const payer = memberMap.get(exp.payerId);
                              const payerLabel = formatMemberName(payer, currentUser);
                              const cat = CATEGORIES[exp.category] ?? CATEGORIES.other;
                              return (
                                <div
                                  key={exp.id}
                                  className={`expense-row ${exp.isSettlement ? "is-settlement" : ""}`}
                                >
                                  <div className="expense-main">
                                    <span
                                      className="category-dot"
                                      style={{
                                        background: exp.isSettlement ? "var(--positive)" : cat.color,
                                      }}
                                    />
                                    <div style={{ minWidth: 0 }}>
                                      <div className="expense-title-line">
                                        <span className="expense-title">{exp.title}</span>
                                        <span className={`pill ${exp.isSettlement ? "pill-brand" : ""}`}>
                                          {exp.isSettlement ? "還款" : cat.label}
                                        </span>
                                        {!exp.isSettlement && exp.splitType !== "equal" && (
                                          <span className="pill">
                                            {SPLIT_TYPE_LABELS[exp.splitType].label}
                                          </span>
                                        )}
                                        {exp.currency !== group.baseCurrency && (
                                          <span className="pill pill-amber num">
                                            {exp.currency} × {exp.exchangeRate}
                                          </span>
                                        )}
                                      </div>

                                      {exp.note && <div className="expense-sub">{exp.note}</div>}

                                      {exp.items.length > 0 && (
                                        <div className="expense-sub">
                                          {exp.items
                                            .map((it) => `${it.name} ${formatMoney(it.amount, exp.currency)}`)
                                            .join("、")}
                                          {exp.serviceFeeRate > 0 && ` (+${exp.serviceFeeRate}%)`}
                                        </div>
                                      )}

                                      <div className="expense-splits-preview">
                                        {exp.splits.map((sp) => (
                                          <span key={sp.memberId} className="split-mini-tag num">
                                            {formatMemberName(memberMap.get(sp.memberId), currentUser)} {formatMoney(sp.owedAmount, exp.currency)}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="payer-cell">
                                    {payer && (
                                      <span
                                        className="avatar avatar-sm"
                                        style={{ background: payer.avatarColor, overflow: "hidden" }}
                                      >
                                        {payer.avatarUrl ? (
                                          // eslint-disable-next-line @next/next/no-img-element
                                          <img
                                            src={payer.avatarUrl}
                                            alt={payerLabel}
                                            style={{ width: "100%", height: "100%", objectFit: "cover" }}
                                          />
                                        ) : (
                                          payerLabel.slice(0, 1)
                                        )}
                                      </span>
                                    )}
                                    <span>
                                      {payerLabel} {exp.isSettlement ? "轉帳" : "付"}
                                    </span>
                                  </div>

                                  <div className="amount-cell">
                                    <div className="amount-primary num">
                                      {formatMoney(exp.amount, exp.currency)}
                                    </div>
                                    {exp.currency !== group.baseCurrency && (
                                      <div className="amount-secondary num">
                                        ≈ {formatMoney(exp.baseAmount, group.baseCurrency)}
                                      </div>
                                    )}
                                  </div>

                                  <div className="row-actions">
                                    {confirmingDeleteId === exp.id ? (
                                      <>
                                        <button
                                          type="button"
                                          className="btn btn-danger btn-sm"
                                          onClick={() => handleDeleteExpense(exp)}
                                        >
                                          確認刪除
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-ghost btn-sm"
                                          onClick={() => setConfirmingDeleteId(null)}
                                        >
                                          取消
                                        </button>
                                      </>
                                    ) : (
                                      <>
                                        {!exp.isSettlement && (
                                          <button
                                            type="button"
                                            className="btn btn-ghost btn-icon"
                                            aria-label="編輯支出"
                                            onClick={() => {
                                              setEditingExpense(exp);
                                              setShowExpenseModal(true);
                                            }}
                                          >
                                            <Edit3 size={15} />
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          className="btn btn-ghost btn-icon"
                                          aria-label="刪除支出"
                                          onClick={() => setConfirmingDeleteId(exp.id)}
                                        >
                                          <Trash2 size={15} />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })
                    )}
                  </section>
                </div>
              )}

              {/* Tab 2: Smart Settlement */}
              {activeTab === "settlement" && (
                <SettlementPanel
                  group={group}
                  currentUser={currentUser}
                  balances={payload.balances}
                  transfers={payload.settlements}
                  shareUrl={shareUrl}
                  onUpdated={handlePayloadUpdated}
                  onToast={showToast}
                />
              )}

              {/* Tab 3: Recurring Bills */}
              {activeTab === "recurring" && (
                <RecurringPanel
                  group={group}
                  currentUser={currentUser}
                  onUpdated={handlePayloadUpdated}
                  onToast={showToast}
                />
              )}

              {/* Tab 4: Analytics */}
              {activeTab === "analytics" && (
                <AnalyticsPanel
                  group={group}
                  currentUser={currentUser}
                  analytics={payload.analytics}
                />
              )}

              {/* Tab 5: Settings & Rates */}
              {activeTab === "settings" && (
                <SettingsPanel
                  group={group}
                  shareUrl={shareUrl}
                  currentUser={currentUser}
                  social={activeSocial}
                  onSocialUpdated={setSocial}
                  onOpenChat={openFriendsChat}
                  onUpdated={handlePayloadUpdated}
                  onDeleted={async () => {
                    const res = await fetch("/api/groups", { cache: "no-store" });
                    const data = await res.json();
                    const list: GroupSummary[] = data.groups ?? [];
                    setGroups(list);
                    if (list[0]) {
                      await loadGroup(list[0].id);
                      setActiveTab("expenses");
                    } else {
                      setPayload(null);
                    }
                  }}
                  onToast={showToast}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* iOS Thumb-Zone Floating Add Expense Button (mobile) */}
      {group && payload && (
        <button
          id="ios-fab-add-expense-btn"
          type="button"
          className="ios-fab"
          onClick={() => {
            setEditingExpense(null);
            setShowExpenseModal(true);
          }}
          aria-label="新增支出"
        >
          <Plus size={19} strokeWidth={2.5} />
          <span>記一筆</span>
        </button>
      )}

      {/* iOS Bottom Tab Bar (mobile) */}
      {group && payload && (
        <nav className="ios-tabbar" aria-label="底部功能列">
          <button
            type="button"
            className={`ios-tabbar-item ${activeTab === "expenses" ? "active" : ""}`}
            onClick={() => setActiveTab("expenses")}
          >
            <Receipt size={21} />
            <span>明細</span>
          </button>
          <button
            type="button"
            className={`ios-tabbar-item ${activeTab === "settlement" ? "active" : ""}`}
            onClick={() => setActiveTab("settlement")}
          >
            <ArrowLeftRight size={21} />
            <span>結算</span>
            {payload.settlements.length > 0 && (
              <span className="ios-tabbar-badge num">{payload.settlements.length}</span>
            )}
          </button>
          <button
            type="button"
            className={`ios-tabbar-item ${activeTab === "recurring" ? "active" : ""}`}
            onClick={() => setActiveTab("recurring")}
          >
            <CalendarClock size={21} />
            <span>固定</span>
          </button>
          <button
            type="button"
            className={`ios-tabbar-item ${activeTab === "analytics" ? "active" : ""}`}
            onClick={() => setActiveTab("analytics")}
          >
            <BarChart3 size={21} />
            <span>統計</span>
          </button>
          <button
            type="button"
            className={`ios-tabbar-item ${activeTab === "settings" ? "active" : ""}`}
            onClick={() => setActiveTab("settings")}
          >
            <Settings size={21} />
            <span>設定</span>
          </button>
        </nav>
      )}

      {/* Notifications Center & Push Settings Modal */}
      {showNotificationsModal && (
        <NotificationsModal
          notifications={notifications}
          unreadCount={unreadNotificationCount}
          pushEnabled={pushEnabled}
          vapidPublicKey={vapidPublicKey}
          onRefresh={refreshNotifications}
          onMarkAllRead={async () => {
            await fetch("/api/notifications", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ all: true }),
            });
            await refreshNotifications();
          }}
          onSelectNotification={async (n) => {
            if (!n.readAt) {
              await fetch("/api/notifications", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: n.id }),
              }).catch(() => {});
              void refreshNotifications();
            }
            setShowNotificationsModal(false);

            if (n.type === "dm" || n.type === "friend_request" || n.type === "friend_accepted") {
              openFriendsChat(n.friendUserId);
              return;
            }
            if (n.groupId) {
              if (n.groupId !== activeGroupId) {
                await loadGroup(n.groupId);
              }
              setActiveTab(n.type === "settlement" ? "settlement" : "expenses");
            }
          }}
          onClose={() => setShowNotificationsModal(false)}
          onToast={showToast}
        />
      )}

      {/* Create Group Modal */}
      {showGroupModal && (
        <GroupModal
          currentUser={currentUser}
          friends={activeSocial.friends}
          onSocialUpdated={setSocial}
          onClose={() => setShowGroupModal(false)}
          onCreated={async (newGroupId, openInvite) => {
            setShowGroupModal(false);
            await refreshGroupList();
            await loadGroup(newGroupId);
            setActiveTab("expenses");
            if (openInvite) {
              setShowInviteModal(true);
            }
            showToast("已建立新的分帳群組！");
          }}
        />
      )}

      {/* Friends & Direct Message Chat Modal */}
      {showFriendsModal && (
        <FriendsChatModal
          currentUser={currentUser}
          social={activeSocial}
          initialFriendUserId={chatTargetUserId}
          realtimeTick={socialRealtimeTick}
          onSocialUpdated={setSocial}
          onRefreshSocial={refreshSocial}
          onClose={() => {
            setShowFriendsModal(false);
            setChatTargetUserId(null);
          }}
          onToast={showToast}
        />
      )}

      {/* Invite Modal */}
      {showInviteModal && group && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowInviteModal(false);
          }}
        >
          <div className="modal-panel" style={{ maxWidth: 440 }}>
            <div className="sheet-grabber" />
            <div className="modal-header">
              <h2>邀請加入「{group.name}」</h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setShowInviteModal(false)}
                aria-label="關閉"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div className="field">
                <span className="label">邀請連結（朋友登入後自動加入）</span>
                <div className="summary-box" style={{ padding: "10px 12px" }}>
                  {`${shareUrl}?invite=1`}
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ alignSelf: "flex-start" }}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(`${shareUrl}?invite=1`);
                      showToast("已複製邀請連結");
                    } catch {
                      showToast(`邀請碼：#${group.shareCode}`);
                    }
                  }}
                >
                  複製連結（#{group.shareCode}）
                </button>
              </div>

              {!group.members.some((m) => isCurrentUserMember(m, currentUser)) && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={joiningInvite}
                  onClick={async () => {
                    setJoiningInvite(true);
                    try {
                      const res = await fetch(`/api/groups/${group.id}/join`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({}),
                      });
                      const data = await res.json();
                      if (!res.ok) {
                        showToast(data.error || "加入失敗");
                        return;
                      }
                      handlePayloadUpdated(data);
                      setShowInviteModal(false);
                      showToast(`已加入「${group.name}」`);
                    } finally {
                      setJoiningInvite(false);
                    }
                  }}
                >
                  {joiningInvite ? "加入中..." : `以「${currentUser.displayName}」加入群組`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Expense Modal */}
      {showExpenseModal && group && (
        <ExpenseModal
          group={group}
          currentUser={currentUser}
          editingExpense={editingExpense}
          onClose={() => {
            setShowExpenseModal(false);
            setEditingExpense(null);
          }}
          onSaved={(updatedPayload) => {
            setShowExpenseModal(false);
            setEditingExpense(null);
            handlePayloadUpdated(updatedPayload);
            showToast(editingExpense ? "已更新帳目" : "已記一筆");
          }}
        />
      )}

      {/* Profile Modal (Avatar Upload, Handle, Payment Info, Account Deletion) */}
      {showProfileModal && (
        <ProfileModal
          user={currentUser}
          onClose={() => setShowProfileModal(false)}
          onUpdated={(updated) => {
            setCurrentUser(updated);
            setShowProfileModal(false);
            if (activeGroupId) loadGroup(activeGroupId, false);
          }}
          onLoggedOut={() => {
            router.replace("/");
            router.refresh();
          }}
          onToast={showToast}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <Check size={15} />
          <span>{toast}</span>
        </div>
      )}
    </>
  );
}
