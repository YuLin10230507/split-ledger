"use client";

import { useState } from "react";
import {
  ArrowLeftRight,
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  MessageCircle,
  Receipt,
  Send,
  UserPlus,
  X,
} from "lucide-react";
import type { AppNotification, NotificationType } from "@/lib/types";

interface NotificationsModalProps {
  notifications: AppNotification[];
  unreadCount: number;
  pushEnabled: boolean;
  vapidPublicKey: string;
  onRefresh: () => Promise<void>;
  onSelectNotification: (n: AppNotification) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onClose: () => void;
  onToast: (msg: string) => void;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function formatRelativeTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (diffSec < 60) return "剛剛";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分鐘前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小時前`;
  if (diffSec < 172800) return "昨天";
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function NotificationIcon({ type }: { type: NotificationType }) {
  if (type === "expense") return <Receipt size={16} />;
  if (type === "settlement") return <ArrowLeftRight size={16} />;
  if (type === "dm") return <MessageCircle size={16} />;
  return <UserPlus size={16} />;
}

function detectPushEnvironment() {
  if (typeof window === "undefined") {
    return {
      isIos: false,
      isStandalone: false,
      supported: false,
      permission: "default" as NotificationPermission,
    };
  }
  const ua = window.navigator.userAgent || "";
  const isIos = /iPad|iPhone|iPod/i.test(ua);
  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  const supported =
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
  const permission: NotificationPermission =
    "Notification" in window ? Notification.permission : "default";
  return { isIos, isStandalone, supported, permission };
}

export function NotificationsModal({
  notifications,
  unreadCount,
  pushEnabled,
  vapidPublicKey,
  onRefresh,
  onSelectNotification,
  onMarkAllRead,
  onClose,
  onToast,
}: NotificationsModalProps) {
  const [env] = useState(detectPushEnvironment);
  const [permission, setPermission] = useState<NotificationPermission>(env.permission);
  const [busyPush, setBusyPush] = useState(false);
  const [testingPush, setTestingPush] = useState(false);

  const handleEnablePush = async () => {
    if (!env.supported) {
      onToast("此瀏覽器不支援系統推播");
      return;
    }
    if (!vapidPublicKey) {
      onToast("推播金鑰尚未就緒，請稍後再試");
      return;
    }

    setBusyPush(true);
    try {
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;

      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") {
        onToast("尚未取得通知權限，請於系統設定允許通知");
        return;
      }

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      const json = sub.toJSON();
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: json.keys,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "註冊系統推播失敗");
        return;
      }
      await onRefresh();
      onToast("已開啟系統推播通知！");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "開啟系統推播失敗");
    } finally {
      setBusyPush(false);
    }
  };

  const handleDisablePush = async () => {
    setBusyPush(true);
    try {
      let endpoint: string | null = null;
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager?.getSubscription();
        if (sub) {
          endpoint = sub.endpoint;
          await sub.unsubscribe().catch(() => {});
        }
      }
      await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });
      await onRefresh();
      onToast("已關閉此裝置的系統推播");
    } catch {
      onToast("關閉系統推播失敗");
    } finally {
      setBusyPush(false);
    }
  };

  const handleTestPush = async () => {
    setTestingPush(true);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "測試推播失敗");
        return;
      }
      if (data.sent > 0) {
        onToast("已送出測試推播，請留意手機系統通知！");
      } else {
        onToast("推播未成功送達，建議重新關閉並開啟系統推播");
        await onRefresh();
      }
    } catch {
      onToast("網路連線異常，測試失敗");
    } finally {
      setTestingPush(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notifications-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel notif-modal">
        <div className="sheet-grabber" />

        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <h2 id="notifications-modal-title" style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <Bell size={18} color="var(--brand)" />
              通知
            </h2>
            {unreadCount > 0 && <span className="pill pill-brand num">{unreadCount} 未讀</span>}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {unreadCount > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void onMarkAllRead()}
              >
                <CheckCheck size={14} />
                全部已讀
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={onClose}
              aria-label="關閉"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* System Push Status & Controls */}
        <div className="notif-push-banner">
          {env.isIos && !env.isStandalone ? (
            <div className="notif-push-info">
              <BellRing size={16} color="var(--brand)" style={{ flexShrink: 0 }} />
              <span>請從主畫面的 SplitLedger 圖示開啟，即可啟用 iPhone 系統推播與紅點提醒。</span>
            </div>
          ) : !env.supported ? (
            <div className="notif-push-info">
              <BellOff size={16} color="var(--ink-muted)" style={{ flexShrink: 0 }} />
              <span>此瀏覽器不支援背景推播，App 內即時通知仍正常運作。</span>
            </div>
          ) : permission === "denied" ? (
            <div className="notif-push-info">
              <BellOff size={16} color="var(--negative)" style={{ flexShrink: 0 }} />
              <span>通知權限已被封鎖，請至手機「設定 → 通知 → SplitLedger」開啟權限。</span>
            </div>
          ) : pushEnabled && permission === "granted" ? (
            <div className="notif-push-row">
              <div className="notif-push-info">
                <BellRing size={16} color="var(--positive)" style={{ flexShrink: 0 }} />
                <span>系統推播已開啟（私訊、記帳、還款都會提醒）</span>
              </div>
              <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  disabled={testingPush || busyPush}
                  onClick={handleTestPush}
                >
                  <Send size={12} />
                  {testingPush ? "傳送中..." : "測試"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  disabled={busyPush}
                  onClick={handleDisablePush}
                >
                  關閉
                </button>
              </div>
            </div>
          ) : (
            <div className="notif-push-row">
              <div className="notif-push-info">
                <BellRing size={16} color="var(--brand)" style={{ flexShrink: 0 }} />
                <span>開啟系統推播，鎖屏也能收到記帳、還款與私訊提醒</span>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ flexShrink: 0 }}
                disabled={busyPush}
                onClick={handleEnablePush}
              >
                {busyPush ? "設定中..." : "開啟推播"}
              </button>
            </div>
          )}
        </div>

        {/* Notifications Feed */}
        <div className="modal-body notif-list-body">
          {notifications.length === 0 ? (
            <div className="empty-state" style={{ padding: "42px 20px" }}>
              <Bell size={30} color="var(--ink-muted)" />
              <h3 style={{ fontSize: 15 }}>目前沒有通知</h3>
              <p style={{ fontSize: 13, margin: 0 }}>
                有新記帳、還款紀錄或好友私訊時會顯示在這裡
              </p>
            </div>
          ) : (
            <div className="notif-list">
              {notifications.map((n) => {
                const isUnread = !n.readAt;
                return (
                  <button
                    key={n.id}
                    type="button"
                    className={`notif-item ${isUnread ? "unread" : ""}`}
                    onClick={() => void onSelectNotification(n)}
                  >
                    <span className={`notif-icon-badge type-${n.type}`}>
                      <NotificationIcon type={n.type} />
                    </span>
                    <div className="notif-item-main">
                      <div className="notif-item-top">
                        <span className="notif-item-title">{n.title}</span>
                        <span className="notif-item-time num">{formatRelativeTime(n.createdAt)}</span>
                      </div>
                      <div className="notif-item-body">{n.body}</div>
                    </div>
                    {isUnread && <span className="notif-unread-dot" aria-label="未讀" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
