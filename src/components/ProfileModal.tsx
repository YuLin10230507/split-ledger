"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Camera, Check, LogOut, Trash2, X } from "lucide-react";
import { AVATAR_PALETTE, CURRENCIES } from "@/lib/constants";
import { applyThemeColor, THEME_PRESETS } from "@/lib/themes";
import type { UserProfile } from "@/lib/types";

interface ProfileModalProps {
  user: UserProfile;
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
  onLoggedOut: () => void;
  onToast: (msg: string) => void;
}

/** Resize uploaded avatar image to a crisp 256x256 square JPEG data URL client-side */
function compressAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("讀取圖片失敗"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("圖片格式不支援"));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("無法處理圖片"));
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ProfileModal({
  user,
  onClose,
  onUpdated,
  onLoggedOut,
  onToast,
}: ProfileModalProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [handle, setHandle] = useState(user.handle);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl);
  const [avatarColor, setAvatarColor] = useState(user.avatarColor);
  const [paymentNote, setPaymentNote] = useState(user.paymentNote);
  const [defaultCurrency, setDefaultCurrency] = useState(user.defaultCurrency);
  const [themeHex, setThemeHex] = useState(user.themeHex);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressAvatarFile(file);
      setAvatarUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "頭像上傳失敗");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName,
          handle,
          avatarUrl,
          avatarColor,
          paymentNote,
          defaultCurrency,
          themeHex,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "更新個人檔案失敗");
        return;
      }
      applyThemeColor(data.user.themeHex);
      onUpdated(data.user);
      onToast("已更新個人檔案並同步至群組");
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    onLoggedOut();
    onToast("已登出帳號");
  };

  const handleDeleteAccount = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setDeleting(true);
    try {
      const res = await fetch("/api/auth/account", { method: "DELETE" });
      if (res.ok) {
        onLoggedOut();
        onToast("帳號與個人資料已永久刪除");
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "刪除失敗");
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleCancel = () => {
    applyThemeColor(user.themeHex);
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCancel();
      }}
    >
      <div className="modal-panel" style={{ maxWidth: 520 }}>
        <div className="sheet-grabber" />
        <div className="modal-header">
          <h2 id="profile-modal-title">個人檔案設定</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={handleCancel} aria-label="關閉">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSave}>
          <div className="modal-body">
            {error && <div className="error-banner">{error}</div>}

            {/* Avatar Upload & Color Picker */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                style={{
                  position: "relative",
                  width: 82,
                  height: 82,
                  borderRadius: "50%",
                  border: "none",
                  padding: 0,
                  overflow: "hidden",
                  background: avatarColor,
                  color: "#fff",
                  fontSize: 28,
                  fontWeight: 700,
                }}
                aria-label="上傳個人頭像"
              >
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatarUrl} alt="個人頭像" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  displayName.slice(0, 1) || "我"
                )}
                <span
                  style={{
                    position: "absolute",
                    right: 0,
                    bottom: 0,
                    width: 26,
                    height: 26,
                    borderRadius: "50%",
                    background: "var(--brand)",
                    color: "#fff",
                    display: "grid",
                    placeItems: "center",
                    border: "2px solid var(--bg-surface)",
                  }}
                >
                  <Camera size={13} />
                </span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                style={{ display: "none" }}
              />
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {AVATAR_PALETTE.slice(0, 6).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setAvatarUrl(null);
                      setAvatarColor(c);
                    }}
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: "50%",
                      border: !avatarUrl && avatarColor === c ? "2px solid var(--ink-primary)" : "none",
                      background: c,
                    }}
                    aria-label="選擇頭像背景色"
                  />
                ))}
                {avatarUrl && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setAvatarUrl(null)}
                  >
                    移除照片
                  </button>
                )}
              </div>
              <span className="helper num">{user.email}（Email 帳號）</span>
            </div>

            <div className="form-grid">
              <div className="field">
                <label className="label" htmlFor="prof-name">
                  顯示暱稱
                </label>
                <input
                  id="prof-name"
                  className="input"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="prof-handle">
                  專屬好友 ID
                </label>
                <input
                  id="prof-handle"
                  className="input num"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                />
              </div>

              <div className="field field-full">
                <label className="label" htmlFor="prof-payment">
                  收款資訊備註（方便朋友結算轉帳，選填）
                </label>
                <input
                  id="prof-payment"
                  className="input"
                  placeholder="例如：玉山 (808) 0123-456-789012 / LINE Pay"
                  value={paymentNote}
                  onChange={(e) => setPaymentNote(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="prof-currency">
                  預設主幣別
                </label>
                <select
                  id="prof-currency"
                  className="select"
                  value={defaultCurrency}
                  onChange={(e) => setDefaultCurrency(e.target.value)}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label className="label">個人主題色（套用至所有群組）</label>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", paddingTop: 6 }}>
                  {THEME_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setThemeHex(p.hex);
                        applyThemeColor(p.hex);
                      }}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: "50%",
                        border: "none",
                        background: p.hex,
                        color: "#fff",
                        display: "grid",
                        placeItems: "center",
                      }}
                      title={p.name}
                    >
                      {themeHex.toLowerCase() === p.hex.toLowerCase() && <Check size={12} />}
                    </button>
                  ))}
                  <label
                    title="自訂個人主題色"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "2px 8px",
                      borderRadius: "var(--radius-pill)",
                      border: "0.5px solid var(--border-strong)",
                      background: "var(--bg-subtle)",
                      fontSize: 12,
                      cursor: "pointer",
                      height: 24,
                    }}
                  >
                    <input
                      type="color"
                      value={themeHex}
                      onChange={(e) => {
                        setThemeHex(e.target.value);
                        applyThemeColor(e.target.value);
                      }}
                      style={{
                        width: 14,
                        height: 14,
                        border: "none",
                        padding: 0,
                        background: "transparent",
                        cursor: "pointer",
                      }}
                    />
                    <span>自訂</span>
                  </label>
                </div>
              </div>
            </div>

            {/* App Store Compliance: Legal links + Logout + Permanent Account Deletion */}
            <div
              style={{
                borderTop: "0.5px solid var(--border)",
                paddingTop: 14,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
                  <LogOut size={14} />
                  登出帳號
                </button>

                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  {confirmDelete ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={deleting}
                        onClick={handleDeleteAccount}
                      >
                        {deleting ? "刪除中..." : "確認永久刪除帳號"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setConfirmDelete(false)}
                      >
                        取消
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={handleDeleteAccount}
                    >
                      <Trash2 size={14} />
                      永久刪除帳號
                    </button>
                  )}
                </div>
              </div>

              <div className="helper" style={{ display: "flex", gap: 12 }}>
                <Link href="/privacy" style={{ color: "var(--ink-muted)" }}>
                  隱私權政策
                </Link>
                <Link href="/terms" style={{ color: "var(--ink-muted)" }}>
                  服務條款
                </Link>
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={handleCancel}>
              取消
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "儲存中..." : "儲存個人檔案"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
