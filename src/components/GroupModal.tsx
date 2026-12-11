"use client";

import { useEffect, useState } from "react";
import { Check, Link2, Search, UserPlus, X } from "lucide-react";
import { CURRENCIES, GROUP_MODES } from "@/lib/constants";
import type { Friend, GroupMode } from "@/lib/types";

interface GroupModalProps {
  onClose: () => void;
  onCreated: (groupId: string, openInviteSheet?: boolean) => void;
}

export function GroupModal({ onClose, onCreated }: GroupModalProps) {
  const [name, setName] = useState("");
  const [mode, setMode] = useState<GroupMode>("dining");
  const [baseCurrency, setBaseCurrency] = useState("TWD");
  const [description, setDescription] = useState("");
  const [creatorName, setCreatorName] = useState("我");

  // LINE-style friend picker state
  const [friends, setFriends] = useState<Friend[]>([]);
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [friendSearch, setFriendSearch] = useState("");
  const [showAddFriend, setShowAddFriend] = useState(false);
  const [newFriendName, setNewFriendName] = useState("");
  const [newFriendHandle, setNewFriendHandle] = useState("");
  const [addingFriend, setAddingFriend] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/friends", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.friends)) setFriends(data.friends);
      })
      .catch(() => {});
  }, []);

  const toggleFriend = (id: string) => {
    setSelectedFriendIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAddFriend = async () => {
    if (!newFriendName.trim()) return;
    setAddingFriend(true);
    setError("");
    try {
      const res = await fetch("/api/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newFriendName.trim(),
          handle: newFriendHandle.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "新增好友失敗");
        return;
      }
      setFriends(data.friends ?? []);
      if (data.friend?.id) {
        setSelectedFriendIds((prev) => [...prev, data.friend.id]);
      }
      setNewFriendName("");
      setNewFriendHandle("");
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

    const finalNames = Array.from(
      new Set([creatorName.trim() || "我", ...selectedFriends.map((f) => f.name)])
    );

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
          <h2 id="group-modal-title">建立新的分帳群組</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="關閉">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {error && <div className="error-banner">{error}</div>}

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
                  placeholder="我"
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

            {/* LINE-style Friend Picker */}
            <div className="field">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="label">從好友名單邀請（已選 {selectedFriends.length} 位）</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowAddFriend((v) => !v)}
                >
                  <UserPlus size={14} />
                  {showAddFriend ? "收合" : "加新好友"}
                </button>
              </div>

              {showAddFriend && (
                <div className="preview-strip" style={{ gap: 8 }}>
                  <div className="form-grid">
                    <input
                      className="input"
                      placeholder="好友暱稱（例如：阿明）"
                      value={newFriendName}
                      onChange={(e) => setNewFriendName(e.target.value)}
                    />
                    <input
                      className="input"
                      placeholder="好友 ID（選填，如 @aming）"
                      value={newFriendHandle}
                      onChange={(e) => setNewFriendHandle(e.target.value)}
                    />
                  </div>
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={addingFriend || !newFriendName.trim()}
                      onClick={handleAddFriend}
                    >
                      加入好友並勾選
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
                      <span className="avatar avatar-sm" style={{ background: f.avatarColor }}>
                        {f.name.slice(0, 1)}
                      </span>
                      {f.name}
                      <X size={12} />
                    </button>
                  ))}
                </div>
              )}

              {friends.length === 0 ? (
                <div
                  className="preview-strip"
                  style={{ textAlign: "center", padding: "18px 14px", color: "var(--ink-muted)" }}
                >
                  目前好友名單是空的，可點右上角「加新好友」，或先建立群組後直接用邀請連結找朋友加入。
                </div>
              ) : (
                <>
                  <div className="search-box" style={{ marginTop: 6 }}>
                    <Search size={15} />
                    <input
                      className="input"
                      placeholder="搜尋好友名稱或 @ID..."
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
                            <span className="avatar" style={{ background: f.avatarColor }}>
                              {f.name.slice(0, 1)}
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

              <span className="helper" style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 4 }}>
                <Link2 size={13} />
                也可不先選好友，建立後直接把邀請連結傳到 LINE 讓朋友自己點開加入。
              </span>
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
                  ? `建立並邀請 ${selectedFriends.length} 位好友`
                  : "建立並取得邀請連結"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
