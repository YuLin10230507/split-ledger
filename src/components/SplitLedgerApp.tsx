"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  BarChart3,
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
  User,
  X,
} from "lucide-react";
import { CATEGORIES, formatMemberName, formatMoney, GROUP_MODES, SPLIT_TYPE_LABELS } from "@/lib/constants";
import type {
  AnalyticsSummary,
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
import { AuthModal } from "./AuthModal";
import { ExpenseModal } from "./ExpenseModal";
import { FriendsChatModal } from "./FriendsChatModal";
import { GroupModal } from "./GroupModal";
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
  initialGroups: GroupSummary[];
  initialPayload: GroupPayload | null;
}

type ActiveTab = "expenses" | "settlement" | "recurring" | "analytics" | "settings";

export function SplitLedgerApp({ initialGroups, initialPayload }: SplitLedgerAppProps) {
  const [groups, setGroups] = useState<GroupSummary[]>(initialGroups);
  const [payload, setPayload] = useState<GroupPayload | null>(initialPayload);
  const [activeTab, setActiveTab] = useState<ActiveTab>("expenses");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Modals & inline confirmation
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [social, setSocial] = useState<SocialOverview>(EMPTY_SOCIAL);
  const [showFriendsModal, setShowFriendsModal] = useState(false);
  const [chatTargetUserId, setChatTargetUserId] = useState<string | null>(null);
  const [socialRealtimeTick, setSocialRealtimeTick] = useState(0);
  const showFriendsModalRef = useRef(false);

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [pendingInviteJoin, setPendingInviteJoin] = useState(false);
  const [joinDisplayName, setJoinDisplayName] = useState("");
  const [joiningInvite, setJoiningInvite] = useState(false);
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

  const openFriendsChat = useCallback((friendUserId?: string | null) => {
    setChatTargetUserId(friendUserId ?? null);
    setShowFriendsModal(true);
    setSidebarOpen(false);
  }, []);

  useEffect(() => {
    applyThemeColor(loadSavedThemeColor());
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.user) {
          setCurrentUser(d.user);
          if (d.user.themeHex) applyThemeColor(d.user.themeHex);
        }
      })
      .catch(() => {});

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("invite") === "1") {
        setShowInviteModal(true);
      }
      const notice = params.get("auth_notice");
      if (notice) {
        setToast(notice);
      }
    }
  }, []);

  // Load personal friends & subscribe to real-time social SSE whenever logged in
  useEffect(() => {
    if (!currentUser) {
      return;
    }
    let cancelled = false;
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

    const source = new EventSource("/api/social/events");
    source.addEventListener("social", (event) => {
      refreshSocial();
      setSocialRealtimeTick((t) => t + 1);
      if (!showFriendsModalRef.current) {
        try {
          const parsed = JSON.parse((event as MessageEvent).data);
          if (parsed.type === "dm_received" && parsed.meta?.fromName) {
            showToast(`收到來自 ${parsed.meta.fromName} 的新私訊`);
          } else if (parsed.type === "friend_request" && parsed.meta?.fromName) {
            showToast(`${parsed.meta.fromName} 向你送出了好友邀請`);
          } else if (parsed.type === "friend_accepted" && parsed.meta?.byName) {
            showToast(`${parsed.meta.byName} 已接受你的好友邀請！`);
          }
        } catch {
          // Ignore parse errors
        }
      }
    });

    return () => {
      cancelled = true;
      source.close();
    };
  }, [currentUser, refreshSocial, showToast]);

  const activeSocial = currentUser ? social : EMPTY_SOCIAL;
  const socialBadgeCount = activeSocial.totalUnreadMessages + activeSocial.totalPendingRequests;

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
    }
  }, [activeGroupId, currentUser, loadGroup, refreshGroupList, refreshSocial]);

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
    const ok = await loadGroup(code);
    if (ok) {
      setJoinCode("");
      refreshGroupList();
      showToast(`已開啟協作群組 #${code}`);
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
            onClick={() => (currentUser ? setShowProfileModal(true) : setShowAuthModal(true))}
            aria-label={currentUser ? "個人檔案" : "登入帳號"}
            style={{ overflow: "hidden", padding: 0 }}
          >
            {currentUser?.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={currentUser.avatarUrl} alt={currentUser.displayName} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : currentUser ? (
              <span style={{ fontWeight: 700, fontSize: 13 }}>{currentUser.displayName.slice(0, 1)}</span>
            ) : (
              <User size={17} />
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
            onClick={() => (currentUser ? setShowProfileModal(true) : setShowAuthModal(true))}
          >
            <span
              className="avatar"
              style={{
                background: currentUser ? currentUser.avatarColor : "var(--bg-subtle)",
                color: currentUser ? "#fff" : "var(--ink-secondary)",
                overflow: "hidden",
              }}
            >
              {currentUser?.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={currentUser.avatarUrl} alt={currentUser.displayName} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : currentUser ? (
                currentUser.displayName.slice(0, 1)
              ) : (
                <User size={15} />
              )}
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="group-item-name">
                {currentUser ? currentUser.displayName : "登入 / 註冊"}
              </div>
              {currentUser && (
                <div style={{ fontSize: 12, color: "var(--ink-muted)" }} className="num">
                  {currentUser.handle}
                </div>
              )}
            </div>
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
                  onRequireAuth={() => setShowAuthModal(true)}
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

      {/* Create Group Modal */}
      {showGroupModal && (
        <GroupModal
          currentUser={currentUser}
          friends={activeSocial.friends}
          onSocialUpdated={setSocial}
          onRequireAuth={() => {
            setShowGroupModal(false);
            setShowAuthModal(true);
          }}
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
          onRequireAuth={() => setShowAuthModal(true)}
          onClose={() => {
            setShowFriendsModal(false);
            setChatTargetUserId(null);
          }}
          onToast={showToast}
        />
      )}

      {/* Invite / Self-Join Modal */}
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
                <span className="label">邀請連結</span>
                <div className="summary-box" style={{ padding: "10px 12px" }}>
                  {`${shareUrl}?invite=1`}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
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

              {currentUser ? (
                group.members.some(
                  (m) =>
                    m.userId === currentUser.id ||
                    m.name.trim().toLowerCase() === currentUser.displayName.trim().toLowerCase()
                ) ? (
                  <div className="preview-strip" style={{ alignItems: "center", textAlign: "center" }}>
                    你已在此群組中
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={joiningInvite}
                    onClick={async () => {
                      setJoiningInvite(true);
                      try {
                        const res = await fetch(`/api/groups/${group.id}/join`, {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ name: currentUser.displayName }),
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
                )
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setPendingInviteJoin(true);
                      setShowInviteModal(false);
                      setShowAuthModal(true);
                    }}
                  >
                    登入 / 註冊並加入群組
                  </button>

                  <form
                    className="field"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!joinDisplayName.trim()) return;
                      setJoiningInvite(true);
                      try {
                        const res = await fetch(`/api/groups/${group.id}/join`, {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ name: joinDisplayName.trim() }),
                        });
                        const data = await res.json();
                        if (!res.ok) {
                          showToast(data.error || "加入失敗");
                          return;
                        }
                        handlePayloadUpdated(data);
                        setJoinDisplayName("");
                        setShowInviteModal(false);
                        showToast(`已加入「${group.name}」`);
                      } finally {
                        setJoiningInvite(false);
                      }
                    }}
                  >
                    <div style={{ display: "flex", gap: 8 }}>
                      <input
                        id="invite-join-name"
                        className="input"
                        placeholder="或先填暱稱加入..."
                        value={joinDisplayName}
                        onChange={(e) => setJoinDisplayName(e.target.value)}
                      />
                      <button
                        type="submit"
                        className="btn btn-secondary"
                        disabled={joiningInvite || !joinDisplayName.trim()}
                      >
                        {joiningInvite ? "..." : "加入"}
                      </button>
                    </div>
                  </form>
                </div>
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

      {/* Auth Modal */}
      {showAuthModal && (
        <AuthModal
          onClose={() => {
            setShowAuthModal(false);
            setPendingInviteJoin(false);
          }}
          onAuthenticated={async (user) => {
            setCurrentUser(user);
            if (user.themeHex) applyThemeColor(user.themeHex);
            setShowAuthModal(false);

            if (pendingInviteJoin && activeGroupId) {
              setPendingInviteJoin(false);
              try {
                const res = await fetch(`/api/groups/${activeGroupId}/join`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ name: user.displayName }),
                });
                if (res.ok) {
                  const data = await res.json();
                  handlePayloadUpdated(data);
                  showToast(`歡迎 ${user.displayName}，已加入群組！`);
                  return;
                }
              } catch {
                // Fall back to regular refresh below
              }
            }

            await refreshGroupList();
            if (activeGroupId) {
              await loadGroup(activeGroupId, false);
            }
            showToast(`歡迎，${user.displayName}`);
          }}
        />
      )}

      {/* Profile Modal (Avatar Upload, Handle, Payment Info, Account Deletion) */}
      {showProfileModal && currentUser && (
        <ProfileModal
          user={currentUser}
          onClose={() => setShowProfileModal(false)}
          onUpdated={(updated) => {
            setCurrentUser(updated);
            setShowProfileModal(false);
            if (activeGroupId) loadGroup(activeGroupId, false);
          }}
          onLoggedOut={() => {
            setCurrentUser(null);
            setSocial(EMPTY_SOCIAL);
            setShowProfileModal(false);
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
