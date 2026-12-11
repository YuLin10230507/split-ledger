"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Edit3,
  Link2,
  MessageCircle,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  CURRENCIES,
  formatMemberName,
  getDefaultExchangeRate,
  GROUP_MODES,
  isCurrentUserMember,
} from "@/lib/constants";
import {
  applyThemeColor,
  DEFAULT_THEME_HEX,
  loadSavedThemeColor,
  THEME_PRESETS,
} from "@/lib/themes";
import type { Friend, GroupDetail, GroupMode, SocialOverview, UserProfile } from "@/lib/types";

interface SettingsPanelProps {
  group: GroupDetail;
  shareUrl: string;
  currentUser: UserProfile | null;
  social: SocialOverview;
  onSocialUpdated: (next: SocialOverview) => void;
  onOpenChat: (friendUserId?: string | null) => void;
  onRequireAuth: () => void;
  onUpdated: (payload: unknown) => void;
  onDeleted: () => void;
  onToast: (msg: string) => void;
}

export function SettingsPanel({
  group,
  shareUrl,
  currentUser,
  social,
  onSocialUpdated,
  onOpenChat,
  onRequireAuth,
  onUpdated,
  onDeleted,
  onToast,
}: SettingsPanelProps) {
  const [name, setName] = useState(group.name);
  const [mode, setMode] = useState<GroupMode>(group.mode);
  const [baseCurrency, setBaseCurrency] = useState(group.baseCurrency);
  const [description, setDescription] = useState(group.description);
  const [savingMeta, setSavingMeta] = useState(false);

  const [newMemberName, setNewMemberName] = useState("");
  const [addingMember, setAddingMember] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editingMemberName, setEditingMemberName] = useState("");
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);

  const [friendQuery, setFriendQuery] = useState("");
  const [addingFriend, setAddingFriend] = useState(false);

  const [themeHex, setThemeHex] = useState<string>(DEFAULT_THEME_HEX);

  const [rateCurrency, setRateCurrency] = useState(
    group.baseCurrency === "JPY" ? "TWD" : "JPY"
  );
  const [rateValue, setRateValue] = useState(
    String(
      group.rates.find((r) => r.currency === (group.baseCurrency === "JPY" ? "TWD" : "JPY"))
        ?.rateToBase ??
        getDefaultExchangeRate(
          group.baseCurrency === "JPY" ? "TWD" : "JPY",
          group.baseCurrency
        )
    )
  );
  const [savingRate, setSavingRate] = useState(false);
  const [confirmingDeleteGroup, setConfirmingDeleteGroup] = useState(false);

  useEffect(() => {
    setThemeHex(loadSavedThemeColor());
  }, []);

  const handleSelectTheme = (hex: string) => {
    setThemeHex(hex);
    applyThemeColor(hex);
    onToast("已套用新的主題色");
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMeta(true);
    try {
      const res = await fetch(`/api/groups/${group.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, mode, baseCurrency, description }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "儲存失敗");
        return;
      }
      onUpdated(data);
      onToast("已更新群組設定");
    } finally {
      setSavingMeta(false);
    }
  };

  const handleDirectAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim()) return;
    setAddingMember(true);
    try {
      const res = await fetch(`/api/groups/${group.id}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newMemberName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "新增成員失敗");
        return;
      }
      onUpdated(data);
      setNewMemberName("");
      onToast(`已新增成員 ${newMemberName.trim()}`);
    } finally {
      setAddingMember(false);
    }
  };

  const handleInviteFriendToGroup = async (friend: Friend) => {
    const res = await fetch(`/api/groups/${group.id}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: friend.name,
        userId: friend.userId,
        avatarUrl: friend.avatarUrl,
        avatarColor: friend.avatarColor,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "邀請失敗");
      return;
    }
    onUpdated(data);
    onToast(`已邀請好友 ${friend.name} 加入分帳群組`);
  };

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendQuery.trim()) return;
    setAddingFriend(true);
    try {
      const res = await fetch("/api/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: friendQuery.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "送出好友邀請失敗");
        return;
      }
      onSocialUpdated({
        friends: data.friends ?? [],
        incomingRequests: data.incomingRequests ?? [],
        outgoingRequests: data.outgoingRequests ?? [],
        totalUnreadMessages: data.totalUnreadMessages ?? 0,
        totalPendingRequests: data.totalPendingRequests ?? 0,
      });
      setFriendQuery("");
      if (data.result?.status === "accepted") {
        onToast(`已與 ${data.result.targetName} 成為好友！`);
      } else {
        onToast(`已送出好友邀請給 ${data.result?.targetName ?? ""}`);
      }
    } finally {
      setAddingFriend(false);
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
    onToast(action === "accept" ? "已接受好友邀請！" : "已婉拒好友邀請");
  };

  const handleClaimMember = async (memberId: string) => {
    setBusyMemberId(memberId);
    try {
      const res = await fetch(`/api/groups/${group.id}/members/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ claimSelf: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "綁定失敗");
        return;
      }
      onUpdated(data);
      onToast(`已綁定為你的帳號（${currentUser?.displayName ?? ""}）`);
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleRenameMember = async (memberId: string) => {
    const trimmed = editingMemberName.trim();
    if (!trimmed) return;
    setBusyMemberId(memberId);
    try {
      const res = await fetch(`/api/groups/${group.id}/members/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "改名失敗");
        return;
      }
      setEditingMemberId(null);
      setEditingMemberName("");
      onUpdated(data);
      onToast(`已更新成員名稱為 ${trimmed}`);
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleRemoveMember = async (memberId: string, memberName: string) => {
    const res = await fetch(`/api/groups/${group.id}/members/${memberId}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "無法移除此成員");
      return;
    }
    onUpdated(data);
    onToast(`已移除成員 ${memberName}`);
  };

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rateCurrency === group.baseCurrency) {
      onToast("請選擇與主幣別不同的外幣");
      return;
    }
    setSavingRate(true);
    try {
      const res = await fetch(`/api/groups/${group.id}/rates`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currency: rateCurrency, rateToBase: Number(rateValue) }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "儲存匯率失敗");
        return;
      }
      onUpdated(data);
      onToast(`已儲存鎖定匯率：1 ${rateCurrency} = ${rateValue} ${group.baseCurrency}`);
    } finally {
      setSavingRate(false);
    }
  };

  const handleDeleteGroup = async () => {
    if (!confirmingDeleteGroup) {
      setConfirmingDeleteGroup(true);
      return;
    }
    const res = await fetch(`/api/groups/${group.id}`, { method: "DELETE" });
    if (res.ok) {
      onToast("已刪除群組");
      onDeleted();
    }
  };

  const inviteUrl = shareUrl ? `${shareUrl}?invite=1` : "";
  const memberNamesSet = new Set(group.members.map((m) => m.name));

  return (
    <div className="two-col-grid">
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        {/* Theme Color Customizer */}
        <section className="surface">
          <div className="surface-header">
            <h2 className="surface-title" style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <Palette size={17} />
              主題色
            </h2>
          </div>
          <div className="surface-body">
            <div className="chip-grid" style={{ gap: 10 }}>
              {THEME_PRESETS.map((preset) => {
                const active = themeHex.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`member-chip ${active ? "selected" : ""}`}
                    onClick={() => handleSelectTheme(preset.hex)}
                  >
                    <span
                      style={{
                        width: 16,
                        height: 16,
                        borderRadius: "50%",
                        background: preset.hex,
                        display: "inline-grid",
                        placeItems: "center",
                        color: "#fff",
                      }}
                    >
                      {active && <Check size={10} />}
                    </span>
                    {preset.name}
                  </button>
                );
              })}

              <label
                className="member-chip"
                style={{ cursor: "pointer" }}
                title="自訂主題色"
              >
                <input
                  type="color"
                  value={themeHex}
                  onChange={(e) => handleSelectTheme(e.target.value)}
                  style={{
                    width: 18,
                    height: 18,
                    border: "none",
                    padding: 0,
                    background: "transparent",
                    cursor: "pointer",
                  }}
                />
                <span>自訂色</span>
              </label>
            </div>
          </div>
        </section>

        {/* Group Info */}
        <section className="surface">
          <div className="surface-header">
            <h2 className="surface-title">群組設定</h2>
          </div>
          <form className="surface-body" onSubmit={handleSaveMeta}>
            <div className="form-grid">
              <div className="field field-full">
                <label className="label" htmlFor="set-group-name">
                  名稱
                </label>
                <input
                  id="set-group-name"
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="set-group-mode">
                  情境
                </label>
                <select
                  id="set-group-mode"
                  className="select"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as GroupMode)}
                >
                  {(Object.keys(GROUP_MODES) as GroupMode[]).map((m) => (
                    <option key={m} value={m}>
                      {GROUP_MODES[m].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label className="label" htmlFor="set-base-currency">
                  結算幣別
                </label>
                <select
                  id="set-base-currency"
                  className="select"
                  value={baseCurrency}
                  onChange={(e) => setBaseCurrency(e.target.value)}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field field-full">
                <label className="label" htmlFor="set-group-desc">
                  備註
                </label>
                <input
                  id="set-group-desc"
                  className="input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>

            <div
              style={{
                marginTop: 16,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {confirmingDeleteGroup ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={handleDeleteGroup}
                    >
                      確認刪除
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setConfirmingDeleteGroup(false)}
                    >
                      取消
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={handleDeleteGroup}
                  >
                    <Trash2 size={14} />
                    刪除群組
                  </button>
                )}
              </div>
              <button type="submit" className="btn btn-primary" disabled={savingMeta}>
                <Save size={14} />
                {savingMeta ? "儲存中..." : "儲存"}
              </button>
            </div>
          </form>
        </section>

        {/* Locked Multi-Currency Rates */}
        <section className="surface">
          <div className="surface-header">
            <h2 className="surface-title">鎖定匯率</h2>
            <span className="pill num">基準 {group.baseCurrency}</span>
          </div>
          <div className="surface-body">
            {group.rates.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                {group.rates.map((r) => (
                  <div
                    key={r.currency}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "8px 0",
                      borderBottom: "0.5px solid var(--border)",
                    }}
                  >
                    <span className="num" style={{ fontWeight: 600 }}>
                      1 {r.currency} = {r.rateToBase} {group.baseCurrency}
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setRateCurrency(r.currency);
                        setRateValue(String(r.rateToBase));
                      }}
                    >
                      編輯
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleSaveRate} className="form-grid">
              <div className="field">
                <label className="label" htmlFor="rate-currency">
                  外幣
                </label>
                <select
                  id="rate-currency"
                  className="select"
                  value={rateCurrency}
                  onChange={(e) => {
                    const next = e.target.value;
                    setRateCurrency(next);
                    const locked = group.rates.find((r) => r.currency === next);
                    setRateValue(
                      String(locked?.rateToBase ?? getDefaultExchangeRate(next, group.baseCurrency))
                    );
                  }}
                >
                  {CURRENCIES.filter((c) => c.code !== group.baseCurrency).map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="rate-value">
                  匯率
                </label>
                <input
                  id="rate-value"
                  type="number"
                  step="any"
                  min="0"
                  className="input num"
                  value={rateValue}
                  onChange={(e) => setRateValue(e.target.value)}
                />
              </div>
              <div className="field-full" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() =>
                    setRateValue(String(getDefaultExchangeRate(rateCurrency, group.baseCurrency)))
                  }
                >
                  <RefreshCw size={13} />
                  參考匯率
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={savingRate}>
                  <Plus size={14} />
                  儲存
                </button>
              </div>
            </form>
          </div>
        </section>
      </div>

      {/* Right Column: Invite Link + Members + Friend List */}
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <section className="surface">
          <div className="surface-header">
            <h2 className="surface-title" style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <Link2 size={17} />
              邀請連結
            </h2>
            <span className="pill num">#{group.shareCode}</span>
          </div>
          <div className="surface-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="summary-box" style={{ padding: "10px 12px" }}>
              {inviteUrl}
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ alignSelf: "flex-start" }}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(inviteUrl);
                  onToast("已複製邀請連結");
                } catch {
                  onToast(`邀請碼：${group.shareCode}`);
                }
              }}
            >
              <Copy size={14} />
              複製連結
            </button>
          </div>
        </section>

        <section className="surface">
          <div className="surface-header">
            <h2 className="surface-title">群組成員（{group.members.length}）</h2>
          </div>
          <div className="surface-body">
            <form
              onSubmit={handleDirectAddMember}
              style={{ display: "flex", gap: 8, marginBottom: 12 }}
            >
              <input
                className="input"
                placeholder="新增成員暱稱..."
                value={newMemberName}
                onChange={(e) => setNewMemberName(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-secondary btn-sm"
                disabled={addingMember || !newMemberName.trim()}
              >
                <Plus size={14} />
                新增
              </button>
            </form>

            {(() => {
              const hasSelfMember = Boolean(
                currentUser && group.members.some((x) => isCurrentUserMember(x, currentUser))
              );
              return group.members.map((m) => {
                const isMe = isCurrentUserMember(m, currentUser);
                const displayLabel = formatMemberName(m, currentUser);
                const isEditing = editingMemberId === m.id;
                const canClaim = Boolean(currentUser && !m.userId && !hasSelfMember);

                return (
                  <div
                    key={m.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "9px 0",
                      borderBottom: "0.5px solid var(--border)",
                    }}
                  >
                    {isEditing ? (
                      <form
                        style={{ display: "flex", alignItems: "center", gap: 6, flex: 1 }}
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleRenameMember(m.id);
                        }}
                      >
                        <input
                          className="input"
                          style={{ minHeight: 34, fontSize: 14 }}
                          value={editingMemberName}
                          onChange={(e) => setEditingMemberName(e.target.value)}
                          autoFocus
                        />
                        <button
                          type="submit"
                          className="btn btn-primary btn-sm"
                          disabled={busyMemberId === m.id || !editingMemberName.trim()}
                        >
                          <Check size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={() => setEditingMemberId(null)}
                          aria-label="取消"
                        >
                          <X size={14} />
                        </button>
                      </form>
                    ) : (
                      <>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                          <span
                            className="avatar"
                            style={{ background: m.avatarColor, overflow: "hidden" }}
                          >
                            {m.avatarUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={m.avatarUrl}
                                alt={displayLabel}
                                style={{ width: "100%", height: "100%", objectFit: "cover" }}
                              />
                            ) : (
                              displayLabel.slice(0, 1)
                            )}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 500, display: "flex", alignItems: "center", gap: 6 }}>
                              <span>{displayLabel}</span>
                              {isMe && m.name !== "我" && (
                                <span className="helper">({m.name})</span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                          {canClaim && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={busyMemberId === m.id}
                              onClick={() => handleClaimMember(m.id)}
                            >
                              這是我
                            </button>
                          )}
                          {!m.userId && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              aria-label="重新命名"
                              title="重新命名"
                              onClick={() => {
                                setEditingMemberId(m.id);
                                setEditingMemberName(m.name === "我" ? "" : m.name);
                              }}
                            >
                              <Edit3 size={14} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleRemoveMember(m.id, displayLabel)}
                          >
                            移除
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              });
            })()}
          </div>
        </section>

        <section className="surface">
          <div className="surface-header">
            <h2 className="surface-title">我的好友</h2>
            {currentUser && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onOpenChat()}
              >
                <MessageCircle size={14} />
                私訊
                {social.totalUnreadMessages + social.totalPendingRequests > 0 && (
                  <span className="chat-unread-badge num" style={{ marginLeft: 2 }}>
                    {social.totalUnreadMessages + social.totalPendingRequests}
                  </span>
                )}
              </button>
            )}
          </div>
          <div className="surface-body">
            {!currentUser ? (
              <div className="empty-state" style={{ padding: "18px 10px" }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={onRequireAuth}>
                  登入管理好友
                </button>
              </div>
            ) : (
              <>
                <form
                  onSubmit={handleAddFriend}
                  style={{ display: "flex", gap: 8, marginBottom: 14 }}
                >
                  <input
                    className="input"
                    placeholder="輸入 @ID 或 Email..."
                    value={friendQuery}
                    onChange={(e) => setFriendQuery(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="btn btn-secondary btn-sm"
                    disabled={addingFriend || !friendQuery.trim()}
                  >
                    <UserPlus size={14} />
                    加好友
                  </button>
                </form>

                {social.incomingRequests.length > 0 && (
                  <div
                    className="preview-strip"
                    style={{ marginBottom: 12, gap: 8 }}
                  >
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--brand-ink)" }}>
                      待確認的好友邀請（{social.incomingRequests.length}）
                    </div>
                    {social.incomingRequests.map((req) => (
                      <div
                        key={req.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                          <span
                            className="avatar avatar-sm"
                            style={{ background: req.avatarColor, overflow: "hidden" }}
                          >
                            {req.avatarUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={req.avatarUrl}
                                alt={req.name}
                                style={{ width: "100%", height: "100%", objectFit: "cover" }}
                              />
                            ) : (
                              req.name.slice(0, 1)
                            )}
                          </span>
                          <span style={{ fontWeight: 500, fontSize: 13.5 }}>{req.name}</span>
                          <span className="helper num">{req.handle}</span>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleRespondRequest(req.id, "accept")}
                          >
                            接受
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleRespondRequest(req.id, "decline")}
                          >
                            婉拒
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {social.friends.length === 0 ? (
                  <div className="helper" style={{ textAlign: "center", padding: "12px 8px" }}>
                    尚無好友
                  </div>
                ) : (
                  social.friends.map((f) => {
                    const inGroup =
                      memberNamesSet.has(f.name) ||
                      group.members.some((m) => m.userId && m.userId === f.userId);
                    return (
                      <div
                        key={f.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          padding: "10px 0",
                          borderBottom: "0.5px solid var(--border)",
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => onOpenChat(f.userId)}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                            background: "transparent",
                            border: "none",
                            padding: 0,
                            textAlign: "left",
                            minWidth: 0,
                            flex: 1,
                          }}
                          title={`點擊私訊 ${f.name}`}
                        >
                          <span
                            className="avatar"
                            style={{ background: f.avatarColor, overflow: "hidden" }}
                          >
                            {f.avatarUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={f.avatarUrl}
                                alt={f.name}
                                style={{ width: "100%", height: "100%", objectFit: "cover" }}
                              />
                            ) : (
                              f.name.slice(0, 1)
                            )}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}>
                              <span>{f.name}</span>
                              {f.unreadCount > 0 && (
                                <span className="chat-unread-badge num">{f.unreadCount}</span>
                              )}
                            </div>
                            <div className="helper num">{f.handle}</div>
                          </div>
                        </button>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onOpenChat(f.userId)}
                          >
                            <MessageCircle size={13} />
                            私訊
                          </button>
                          {inGroup ? (
                            <span className="pill">已在群組</span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => handleInviteFriendToGroup(f)}
                            >
                              邀請加入
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: "var(--negative)" }}
                            onClick={async () => {
                              const res = await fetch(`/api/friends?id=${encodeURIComponent(f.id)}`, {
                                method: "DELETE",
                              });
                              const data = await res.json();
                              if (res.ok) {
                                onSocialUpdated({
                                  friends: data.friends ?? [],
                                  incomingRequests: data.incomingRequests ?? [],
                                  outgoingRequests: data.outgoingRequests ?? [],
                                  totalUnreadMessages: data.totalUnreadMessages ?? 0,
                                  totalPendingRequests: data.totalPendingRequests ?? 0,
                                });
                                onToast(`已移除好友 ${f.name}`);
                              }
                            }}
                          >
                            移除
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
