"use client";

import { useState } from "react";
import { Check, Search, UserPlus, X } from "lucide-react";
import { CURRENCIES, GROUP_MODES } from "@/lib/constants";
import type { Friend, GroupMode, SocialOverview, UserProfile } from "@/lib/types";

interface GroupModalProps {
  currentUser: UserProfile | null;
  friends: Friend[];
  onSocialUpdated: (next: SocialOverview) => void;
  onRequireAuth: () => void;
  onClose: () => void;
  onCreated: (groupId: string, openInviteSheet?: boolean) => void;
}

export function GroupModal({
  currentUser,
  friends,
  onSocialUpdated,
  onRequireAuth,
  onClose,
  onCreated,
}: GroupModalProps) {
  const [name, setName] = useState("");
  const [mode, setMode] = useState<GroupMode>("dining");
  const [baseCurrency, setBaseCurrency] = useState(currentUser?.defaultCurrency || "TWD");
  const [description, setDescription] = useState("");
  const [creatorName, setCreatorName] = useState(currentUser?.displayName || "");

  // Personal friend picker state
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [friendSearch, setFriendSearch] = useState("");
  const [showAddFriend, setShowAddFriend] = useState(false);
  const [friendQuery, setFriendQuery] = useState("");
  const [friendNotice, setFriendNotice] = useState("");
  const [addingFriend, setAddingFriend] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const toggleFriend = (id: string) => {
    setSelectedFriendIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAddFriend = async () => {
    if (!friendQuery.trim()) return;
    setAddingFriend(true);
    setError("");
    setFriendNotice("");
    try {
      const res = await fetch("/api/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: friendQuery.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "送出好友邀請失敗");
        return;
      }
      onSocialUpdated({
        friends: data.friends ?? [],
        incomingRequests: data.incomingRequests ?? [],
        outgoingRequests: data.outgoingRequests ?? [],
        totalUnreadMessages: data.totalUnreadMessages ?? 0,
        totalPendingRequests: data.totalPendingRequests ?? 0,
      });
      if (data.result?.status === "accepted" && data.result?.friendshipId) {
        setSelectedFriendIds((prev) => [...prev, data.result.friendshipId]);
        setFriendNotice(`已與 ${data.result.targetName} 成為好友並自動勾選！`);
      } else {
        setFriendNotice(`已送出好友邀請給 ${data.result?.targetName ?? ""}，待對方接受後即可勾選`);
      }
      setFriendQuery("");
      setShowAddFriend(false);
    } finally {
      setAddingFriend(false);
    }
  };

  const selectedFriends = friends.filter((f) => selectedFriendIds.includes(f.id));
  const filteredFriends = friends.filter((f) => {
    const q = friendSearch.trim().toLowerCase();
    if (!q) return true;
    return f.name.toLowerCase().includes(q) || f.handle.toLowerCase().includes(q);
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name.trim()) {
      setError("請輸入分帳本名稱");
      return;
    }

    const rawCreator = creatorName.trim();
    const creatorLabel =
      rawCreator && rawCreator !== "我"
        ? rawCreator
        : currentUser?.displayName?.trim() || "";
    if (!creatorLabel) {
      setError("請輸入你的顯示暱稱（讓朋友辨識是誰）");
      return;
    }

    const linkedMembers = [
      {
        name: creatorLabel,
        userId: currentUser?.id ?? null,
        avatarUrl: currentUser?.avatarUrl ?? null,
        avatarColor: currentUser?.avatarColor,
      },
      ...selectedFriends.map((f) => ({
        name: f.name,
        userId: f.userId,
        avatarUrl: f.avatarUrl,
        avatarColor: f.avatarColor,
      })),
    ];
    const finalNames = Array.from(new Set(linkedMembers.map((m) => m.name)));

    setSubmitting(true);
    try {
      const res = await fetch("/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          mode,
          baseCurrency,
          description: description.trim(),
          memberNames: finalNames,
          members: linkedMembers,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "建立群組失敗");
        return;
      }
      // If user didn't pre-select friends, automatically pop open the invite link sheet
      onCreated(data.group.id, selectedFriends.length === 0);
    } catch {
      setError("網路連線異常，請重試");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="group-modal-title">
      <div className="modal-panel">
        <div className="sheet-grabber" />
        <div className="modal-header">
          <h2 id="group-modal-title">新增群組</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="關閉">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {error && <div className="error-banner">{error}</div>}
            {friendNotice && (
              <div className="preview-strip" style={{ color: "var(--brand-ink)", fontWeight: 500 }}>
                {friendNotice}
              </div>
            )}

            <div className="field">
              <label className="label">使用情境</label>
              <div className="segmented">
                {(Object.keys(GROUP_MODES) as GroupMode[]).map((m) => (
                  <button
                    key={m}
                    id={`group-mode-${m}`}
                    type="button"
                    className={`segmented-btn ${mode === m ? "active" : ""}`}
                    onClick={() => setMode(m)}
                  >
                    {GROUP_MODES[m].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-grid">
              <div className="field">
                <label className="label" htmlFor="new-group-name">
                  帳本名稱
                </label>
                <input
                  id="new-group-name"
                  className="input"
                  placeholder={
                    mode === "travel"
                      ? "例如：大阪京都五日遊"
                      : mode === "living"
                        ? "例如：大安區室友帳本"
                        : "例如：週六熱炒慶功宴"
                  }
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoFocus
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="new-group-currency">
                  結算幣別
                </label>
                <select
                  id="new-group-currency"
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
            </div>

            <div className="form-grid">
              <div className="field">
                <label className="label" htmlFor="new-group-creator">
                  你的顯示名稱
                </label>
                <input
                  id="new-group-creator"
                  className="input"
                  value={creatorName}
                  onChange={(e) => setCreatorName(e.target.value)}
                  placeholder="輸入你的暱稱"
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="new-group-desc">
                  備註（選填）
                </label>
                <input
                  id="new-group-desc"
                  className="input"
                  placeholder="拆帳規則或活動日期"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>

            {/* Personal Friend Picker */}
            <div className="field">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="label">從我的好友名單邀請（已選 {selectedFriends.length} 位）</span>
                {currentUser && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setShowAddFriend((v) => !v)}
                  >
                    <UserPlus size={14} />
                    {showAddFriend ? "收合" : "加新好友"}
                  </button>
                )}
              </div>

              {currentUser && showAddFriend && (
                <div className="preview-strip" style={{ gap: 8 }}>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      className="input"
                      placeholder="輸入朋友的 @ID 或註冊信箱..."
                      value={friendQuery}
                      onChange={(e) => setFriendQuery(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={addingFriend || !friendQuery.trim()}
                      onClick={handleAddFriend}
                    >
                      送出邀請
                    </button>
                  </div>
                </div>
              )}

              {selectedFriends.length > 0 && (
                <div className="chip-grid" style={{ marginTop: 4 }}>
                  {selectedFriends.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className="member-chip selected"
                      onClick={() => toggleFriend(f.id)}
                    >
                      <span
                        className="avatar avatar-sm"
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
                      {f.name}
                      <X size={12} />
                    </button>
                  ))}
                </div>
              )}

              {!currentUser ? (
                <div
                  className="preview-strip"
                  style={{ textAlign: "center", padding: "14px", color: "var(--ink-muted)", alignItems: "center" }}
                >
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={onRequireAuth}
                  >
                    登入從好友名單選取
                  </button>
                </div>
              ) : friends.length === 0 ? (
                <div
                  className="preview-strip"
                  style={{ textAlign: "center", padding: "14px", color: "var(--ink-muted)" }}
                >
                  尚無好友，建立後可用邀請連結加入成員
                </div>
              ) : (
                <>
                  <div className="search-box" style={{ marginTop: 6 }}>
                    <Search size={15} />
                    <input
                      className="input"
                      placeholder="搜尋好友..."
                      value={friendSearch}
                      onChange={(e) => setFriendSearch(e.target.value)}
                    />
                  </div>

                  <div
                    style={{
                      maxHeight: 190,
                      overflowY: "auto",
                      border: "0.5px solid var(--border)",
                      borderRadius: "var(--radius-md)",
                      marginTop: 6,
                    }}
                  >
                    {filteredFriends.map((f) => {
                      const checked = selectedFriendIds.includes(f.id);
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => toggleFriend(f.id)}
                          style={{
                            width: "100%",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            padding: "10px 12px",
                            border: "none",
                            borderBottom: "0.5px solid var(--border)",
                            background: checked ? "var(--brand-soft)" : "var(--bg-surface)",
                            textAlign: "left",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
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
                            <div>
                              <div style={{ fontWeight: 600, fontSize: 14 }}>{f.name}</div>
                              <div className="helper num">{f.handle}</div>
                            </div>
                          </div>
                          <span
                            style={{
                              width: 22,
                              height: 22,
                              borderRadius: "50%",
                              display: "grid",
                              placeItems: "center",
                              border: checked ? "none" : "1.5px solid var(--border-strong)",
                              background: checked ? "var(--brand)" : "transparent",
                              color: "#fff",
                            }}
                          >
                            {checked && <Check size={13} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              取消
            </button>
            <button
              id="create-group-submit"
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting
                ? "建立中..."
                : selectedFriends.length > 0
                  ? `建立並邀請 ${selectedFriends.length} 人`
                  : "建立群組"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
