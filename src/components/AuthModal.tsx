"use client";

import Link from "next/link";
import { useState } from "react";
import { X } from "lucide-react";
import type { UserProfile } from "@/lib/types";

interface AuthModalProps {
  onClose: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthModal({ onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login"
          ? { email, password }
          : { email, password, displayName, handle: handle || undefined };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "認證失敗，請檢查欄位");
        return;
      }
      onAuthenticated(data.user);
    } catch {
      setError("網路連線異常，請重試");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
      <div className="modal-panel" style={{ maxWidth: 440 }}>
        <div className="sheet-grabber" />
        <div className="modal-header">
          <h2 id="auth-modal-title">{mode === "login" ? "登入平帳帳號" : "建立平帳帳號"}</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="關閉">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${mode === "login" ? "active" : ""}`}
              onClick={() => {
                setMode("login");
                setError("");
              }}
            >
              登入
            </button>
            <button
              type="button"
              className={`segmented-btn ${mode === "register" ? "active" : ""}`}
              onClick={() => {
                setMode("register");
                setError("");
              }}
            >
              註冊新帳號
            </button>
          </div>

          {error && <div className="error-banner">{error}</div>}

          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {mode === "register" && (
              <div className="form-grid">
                <div className="field">
                  <label className="label" htmlFor="auth-name">
                    顯示暱稱
                  </label>
                  <input
                    id="auth-name"
                    className="input"
                    required
                    placeholder="例如：小明"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="auth-handle">
                    好友 ID（選填）
                  </label>
                  <input
                    id="auth-handle"
                    className="input"
                    placeholder="@ming_tw"
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="field">
              <label className="label" htmlFor="auth-email">
                電子信箱
              </label>
              <input
                id="auth-email"
                type="email"
                className="input"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="label" htmlFor="auth-password">
                密碼（至少 8 碼）
              </label>
              <input
                id="auth-password"
                type="password"
                className="input"
                required
                minLength={8}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: "100%", marginTop: 4 }}
              disabled={submitting}
            >
              {submitting ? "處理中..." : mode === "login" ? "登入" : "建立帳號"}
            </button>
          </form>

          <p className="helper" style={{ textAlign: "center", margin: "4px 0 0" }}>
            登入後可自訂暱稱、上傳頭像並跨裝置同步主題色 ·{" "}
            <Link href="/privacy" style={{ color: "var(--brand)" }}>
              隱私權政策
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
