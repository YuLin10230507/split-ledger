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
          {/* App Store Guideline 4.8 compliant: Sign in with Apple alongside Google Sign-In */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <a
              href="/api/auth/oauth/apple"
              className="btn"
              style={{
                width: "100%",
                background: "#111111",
                color: "#ffffff",
                textDecoration: "none",
                minHeight: 44,
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
              </svg>
              使用 Apple 帳號繼續
            </a>

            <a
              href="/api/auth/oauth/google"
              className="btn btn-secondary"
              style={{
                width: "100%",
                color: "var(--ink-primary)",
                textDecoration: "none",
                minHeight: 44,
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z" />
                <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z" />
                <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
              </svg>
              使用 Google 帳號繼續
            </a>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              color: "var(--ink-muted)",
              fontSize: 12,
            }}
          >
            <span style={{ flex: 1, height: "0.5px", background: "var(--border)" }} />
            <span>或使用電子信箱</span>
            <span style={{ flex: 1, height: "0.5px", background: "var(--border)" }} />
          </div>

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
            繼續即表示你同意我們的{" "}
            <Link href="/terms" style={{ color: "var(--brand)" }}>
              服務條款
            </Link>{" "}
            與{" "}
            <Link href="/privacy" style={{ color: "var(--brand)" }}>
              隱私權政策
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
