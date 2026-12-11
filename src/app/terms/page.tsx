import Link from "next/link";

export const metadata = {
  title: "服務條款 — 平帳 SplitLedger",
};

export default function TermsPage() {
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
              服務條款（Terms of Service）
            </h1>
            <p className="surface-subtitle">最後更新日期：2026 年 12 月 11 日</p>
          </div>
        </div>
        <div className="surface-body" style={{ display: "flex", flexDirection: "column", gap: 14, fontSize: 14.5 }}>
          <section>
            <h2 style={{ fontSize: 16, marginBottom: 6 }}>1. 服務說明</h2>
            <p style={{ margin: 0, color: "var(--ink-secondary)" }}>
              「平帳 SplitLedger」提供團體聚餐、旅遊與室友日常的記帳、拆帳試算、匯率換算與最少轉帳次數結算建議。本服務僅提供記帳與計算工具，不直接經手任何實際金流或銀行轉帳。
            </p>
          </section>
          <section>
            <h2 style={{ fontSize: 16, marginBottom: 6 }}>2. 帳號責任</h2>
            <p style={{ margin: 0, color: "var(--ink-secondary)" }}>
              使用者應妥善保管個人登入資訊與群組邀請連結。凡持有特定群組邀請連結之成員皆可檢視與協作該群組帳目，請僅將邀請連結分享給同團夥伴。
            </p>
          </section>
          <section>
            <h2 style={{ fontSize: 16, marginBottom: 6 }}>3. 匯率與結算資訊</h2>
            <p style={{ margin: 0, color: "var(--ink-secondary)" }}>
              系統內建之參考匯率僅供記帳參考，實際結算金額以群組鎖定匯率及成員雙方實際約定為準。
            </p>
          </section>
        </div>
      </article>
    </main>
  );
}
