"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Link2, Palette, Plus, RefreshCw, Save, Trash2, UserPlus } from "lucide-react";
import { CURRENCIES, getDefaultExchangeRate, GROUP_MODES } from "@/lib/constants";
import {
  applyThemeColor,
  DEFAULT_THEME_HEX,
  loadSavedThemeColor,
  THEME_PRESETS,
} from "@/lib/themes";
import type { Friend, GroupDetail, GroupMode } from "@/lib/types";

interface SettingsPanelProps {
  group: GroupDetail;
  shareUrl: string;
  onUpdated: (payload: unknown) => void;
  onDeleted: () => void;
  onToast: (msg: string) => void;
}

export function SettingsPanel({
  group,
  shareUrl,
  onUpdated,
  onDeleted,
  onToast,
}: SettingsPanelProps) {
  const [name, setName] = useState(group.name);
  const [mode, setMode] = useState<GroupMode>(group.mode);
  const [baseCurrency, setBaseCurrency] = useState(group.baseCurrency);
  const [description, setDescription] = useState(group.description);
  const [savingMeta, setSavingMeta] = useState(false);

  const [friends, setFriends] = useState<Friend[]>([]);
  const [newFriendName, setNewFriendName] = useState("");
  const [newFriendHandle, setNewFriendHandle] = useState("");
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
    fetch("/api/friends", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.friends)) setFriends(d.friends);
      })
      .catch(() => {});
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

  const handleInviteFriendToGroup = async (friend: Friend) => {
    const res = await fetch(`/api/groups/${group.id}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: friend.name }),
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
    if (!newFriendName.trim()) return;
    setAddingFriend(true);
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
        onToast(data.error || "新增好友失敗");
        return;
      }
      setFriends(data.friends ?? []);
      setNewFriendName("");
      setNewFriendHandle("");
      onToast("已加入好友通訊錄");
    } finally {
      setAddingFriend(false);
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
            <div>
              <h2 className="surface-title" style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <Palette size={17} />
                主題色設定（低彩度莫蘭迪色系）
              </h2>
              <p className="surface-subtitle">選擇柔和耐看的預設色，或自訂專屬主題色</p>
            </div>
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
            <div>
              <h2 className="surface-title">群組基本設定</h2>
              <p className="surface-subtitle">修改名稱、使用情境或主要結算幣別</p>
            </div>
          </div>
          <form className="surface-body" onSubmit={handleSaveMeta}>
            <div className="form-grid">
              <div className="field field-full">
                <label className="label" htmlFor="set-group-name">
                  群組名稱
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
                  使用情境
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
                  主要結算幣別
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
                  備註說明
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
                      確認永久刪除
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
                {savingMeta ? "儲存中..." : "儲存變更"}
              </button>
            </div>
          </form>
        </section>

        {/* Locked Multi-Currency Rates */}
        <section className="surface">
          <div className="surface-header">
            <div>
              <h2 className="surface-title">多幣別鎖定匯率表</h2>
              <p className="surface-subtitle">
                新增外幣支出時自動套用（基準幣別：{group.baseCurrency}）
              </p>
            </div>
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
                  外幣代碼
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
                  換算匯率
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
                  帶入參考匯率
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={savingRate}>
                  <Plus size={14} />
                  儲存匯率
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
            <div>
              <h2 className="surface-title" style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <Link2 size={17} />
                邀請連結加入群組
              </h2>
              <p className="surface-subtitle">把連結貼到 LINE，朋友點開即可輸入暱稱加入</p>
            </div>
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
                  onToast("已複製群組邀請連結！");
                } catch {
                  onToast(`邀請代碼：${group.shareCode}`);
                }
              }}
            >
              <Copy size={14} />
              複製邀請連結
            </button>
          </div>
        </section>

        <section className="surface">
          <div className="surface-header">
            <div>
              <h2 className="surface-title">群組成員（{group.members.length} 位）</h2>
              <p className="surface-subtitle">目前在此分帳群組的參與者</p>
            </div>
          </div>
          <div className="surface-body">
            {group.members.map((m) => (
              <div
                key={m.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "9px 0",
                  borderBottom: "0.5px solid var(--border)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span className="avatar" style={{ background: m.avatarColor }}>
                    {m.name.slice(0, 1)}
                  </span>
                  <span style={{ fontWeight: 500 }}>{m.name}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => handleRemoveMember(m.id, m.name)}
                >
                  移除
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="surface">
          <div className="surface-header">
            <div>
              <h2 className="surface-title">好友名單（像 LINE 一鍵邀請）</h2>
              <p className="surface-subtitle">加好友後即可隨時勾選或邀請加入任何分帳群組</p>
            </div>
          </div>
          <div className="surface-body">
            <form onSubmit={handleAddFriend} className="form-grid" style={{ marginBottom: 14 }}>
              <input
                className="input"
                placeholder="好友暱稱"
                value={newFriendName}
                onChange={(e) => setNewFriendName(e.target.value)}
              />
              <input
                className="input"
                placeholder="好友 ID（選填，如 @alex）"
                value={newFriendHandle}
                onChange={(e) => setNewFriendHandle(e.target.value)}
              />
              <div className="field-full" style={{ display: "flex", justifyContent: "flex-end" }}>
                <button type="submit" className="btn btn-secondary btn-sm" disabled={addingFriend}>
                  <UserPlus size={14} />
                  加為好友
                </button>
              </div>
            </form>

            {friends.length === 0 ? (
              <div className="helper" style={{ textAlign: "center", padding: "14px 8px" }}>
                目前尚無好友，輸入暱稱加入好友後即可隨時邀請進分帳群組。
              </div>
            ) : (
              friends.map((f) => {
                const inGroup = memberNamesSet.has(f.name);
                return (
                  <div
                    key={f.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "9px 0",
                      borderBottom: "0.5px solid var(--border)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span className="avatar" style={{ background: f.avatarColor }}>
                        {f.name.slice(0, 1)}
                      </span>
                      <div>
                        <div style={{ fontWeight: 500, fontSize: 14 }}>{f.name}</div>
                        <div className="helper num">{f.handle}</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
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
                            setFriends(data.friends ?? []);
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
          </div>
        </section>
      </div>
    </div>
  );
}
