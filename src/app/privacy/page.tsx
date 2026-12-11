import Link from "next/link";

export const metadata = {
  title: "隱私權政策 — 平帳 SplitLedger",
};

export default function PrivacyPage() {
  return (
    <main className="main-workspace" style={{ maxWidth: 760 }}>
      <div style={{ marginBottom: 18 }}>
        <Link href="/" className="btn btn-secondary btn-sm" style={{ textDecoration: "none" }}>
          ← 返回平帳 SplitLedger
        </Link>
      </div>
      <article className="surface">
        <div className="surface-header">
          <div>
            <h1 className="surface-title" style={{ fontSize: 22 }}>
              隱私權政策（Privacy Policy）
            </h1>
            <p className="surface-subtitle">最後更新日期：2026 年 12 月 11 日</p>
          </div>
        </div>
        <div className="surface-body" style={{ display: "flex", flexDirection: "column", gap: 14, fontSize: 14.5 }}>
          <section>
            <h2 style={{ fontSize: 16, marginBottom: 6 }}>1. 我們蒐集的資料</h2>
            <p style={{ margin: 0, color: "var(--ink-secondary)" }}>
              當你註冊或使用「平帳 SplitLedger」時，我們僅蒐集提供多人分帳服務所必需之資料，包含：電子信箱、顯示暱稱、自訂好友 ID（@handle）、你主動上傳的個人頭像、選填之收款備註，以及你在群組內建立之記帳與結算紀錄。
            </p>
          </section>
          <section>
            <h2 style={{ fontSize: 16, marginBottom: 6 }}>2. 第三方登入（Apple / Google）</h2>
            <p style={{ margin: 0, color: "var(--ink-secondary)" }}>
              若你選擇使用 Sign in with Apple 或 Google 帳號登入，我們僅接收你的識別代碼（sub）、電子信箱（支援 Apple 隱藏電子郵件）與公開名稱，用於建立並驗證你的平帳帳號，絕不存取你的通訊錄或雲端檔案。
            </p>
          </section>
          <section>
            <h2 style={{ fontSize: 16, marginBottom: 6 }}>3. 資料保護與用途</h2>
            <p style={{ margin: 0, color: "var(--ink-secondary)" }}>
              所有密碼皆經由高強度單向加密雜湊（scrypt + 隨機鹽值）保護，登入階段採用 HttpOnly 安全憑證。我們絕不向第三方出售或分享你的個人與帳務資料，亦不使用於跨 App 廣告追蹤。
            </p>
          </section>
          <section>
            <h2 style={{ fontSize: 16, marginBottom: 6 }}>4. 帳號與資料刪除權（App Store 規範 5.1.1(v)）</h2>
            <p style={{ margin: 0, color: "var(--ink-secondary)" }}>
              你隨時可以在 App 內「個人檔案 → 永久刪除帳號」直接刪除你的帳號、頭像、個人資料與所有登入憑證，無須另行寄信申請。刪除後個人資料將立即永久移除，無法復原。
            </p>
          </section>
        </div>
      </article>
    </main>
  );
}
