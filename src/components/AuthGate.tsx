"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BookOpen } from "lucide-react";
import { applyThemeColor, loadSavedThemeColor } from "@/lib/themes";

interface AuthGateProps {
  inviteGroup?: {
    id: string;
    name: string;
    shareCode: string;
  } | null;
}

export function AuthGate({ inviteGroup }: AuthGateProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">(inviteGroup ? "register" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    applyThemeColor(loadSavedThemeColor());
  }, []);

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
        setError(data.error || "登入失敗，請檢查欄位");
        return;
      }

      if (data.user?.themeHex) {
        applyThemeColor(data.user.themeHex);
      }

      if (inviteGroup) {
        await fetch(`/api/groups/${encodeURIComponent(inviteGroup.id)}/join`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }).catch(() => {});
        router.replace(`/g/${inviteGroup.shareCode}`);
        router.refresh();
        return;
      }

      router.replace("/");
      router.refresh();
    } catch {
      setError("網路連線異常，請重試");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-gate-screen">
      <section className="auth-gate-card surface">
        <div className="auth-gate-brand">
          <div className="brand-mark" style={{ width: 46, height: 46, borderRadius: 14 }}>
            <BookOpen size={24} />
          </div>
          <h1>平帳 SplitLedger</h1>
          {inviteGroup && (
            <span className="pill pill-brand" style={{ marginTop: 4 }}>
              邀請加入「{inviteGroup.name}」
            </span>
          )}
        </div>

        <div className="segmented" style={{ marginBottom: 16 }}>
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
            註冊帳號
          </button>
        </div>

        {error && (
          <div className="error-banner" style={{ marginBottom: 12 }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {mode === "register" && (
            <div className="form-grid">
              <div className="field">
                <label className="label" htmlFor="gate-name">
                  顯示暱稱
                </label>
                <input
                  id="gate-name"
                  className="input"
                  required
                  placeholder="例如：yU"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="gate-handle">
                  好友 ID（選填）
                </label>
                <input
                  id="gate-handle"
                  className="input"
                  placeholder="@yu"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="field">
            <label className="label" htmlFor="gate-email">
              電子信箱
            </label>
            <input
              id="gate-email"
              type="email"
              className="input"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="label" htmlFor="gate-password">
              密碼（至少 8 碼）
            </label>
            <input
              id="gate-password"
              type="password"
              className="input"
              required
              minLength={8}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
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
            {submitting
              ? "處理中..."
              : inviteGroup
                ? mode === "login"
                  ? "登入並加入群組"
                  : "註冊並加入群組"
                : mode === "login"
                  ? "登入"
                  : "建立帳號"}
          </button>
        </form>

        <div
          className="helper"
          style={{ display: "flex", justifyContent: "center", gap: 14, marginTop: 16 }}
        >
          <Link href="/privacy" style={{ color: "var(--ink-muted)" }}>
            隱私權政策
          </Link>
          <Link href="/terms" style={{ color: "var(--ink-muted)" }}>
            服務條款
          </Link>
        </div>
      </section>
    </main>
  );
}
