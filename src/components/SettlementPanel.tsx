"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  Link2,
  Send,
} from "lucide-react";
import { formatMoney } from "@/lib/constants";
import { buildSettlementSummaryText } from "@/lib/export-utils";
import type { GroupDetail, MemberBalance, SettlementTransfer } from "@/lib/types";

interface SettlementPanelProps {
  group: GroupDetail;
  balances: MemberBalance[];
  transfers: SettlementTransfer[];
  shareUrl: string;
  onUpdated: (payload: unknown) => void;
  onToast: (msg: string) => void;
}

export function SettlementPanel({
  group,
  balances,
  transfers,
  shareUrl,
  onUpdated,
  onToast,
}: SettlementPanelProps) {
  const [settlingIdx, setSettlingIdx] = useState<number | null>(null);
  const [fromId, setFromId] = useState(group.members[0]?.id ?? "");
  const [toId, setToId] = useState(group.members[1]?.id ?? group.members[0]?.id ?? "");
  const [customAmount, setCustomAmount] = useState("");
  const [customNote, setCustomNote] = useState("");
  const [submittingCustom, setSubmittingCustom] = useState(false);

  const summaryText = useMemo(
    () => buildSettlementSummaryText(group, balances, transfers, shareUrl),
    [balances, group, shareUrl, transfers]
  );

  const maxAbsBalance = useMemo(
    () => Math.max(1, ...balances.map((b) => Math.abs(b.netBalanceBase))),
    [balances]
  );

  const handleRecordTransfer = async (transfer: SettlementTransfer, idx: number) => {
    setSettlingIdx(idx);
    try {
      const res = await fetch(`/api/groups/${group.id}/settlements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromMemberId: transfer.fromMemberId,
          toMemberId: transfer.toMemberId,
          amount: transfer.amountBase,
          note: "依智慧結算建議完成還款",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "記錄還款失敗");
        return;
      }
      onUpdated(data);
      onToast(`已記錄 ${transfer.fromMemberName} 還款給 ${transfer.toMemberName}`);
    } finally {
      setSettlingIdx(null);
    }
  };

  const handleCustomRepayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(customAmount);
    if (!amount || amount <= 0 || fromId === toId) {
      onToast("請選擇不同成員並輸入大於 0 的還款金額");
      return;
    }
    setSubmittingCustom(true);
    try {
      const res = await fetch(`/api/groups/${group.id}/settlements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromMemberId: fromId,
          toMemberId: toId,
          amount,
          note: customNote.trim() || "手動還款紀錄",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "記錄失敗");
        return;
      }
      setCustomAmount("");
      setCustomNote("");
      onUpdated(data);
      onToast("已記錄還款轉帳");
    } finally {
      setSubmittingCustom(false);
    }
  };

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(label);
    } catch {
      onToast("複製失敗，請手動選取文字複製");
    }
  };

  return (
    <div className="two-col-grid">
      {/* Left column: Smart transfers + manual repayment */}
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <section className="surface">
          <div className="surface-header">
            <div>
              <h2 className="surface-title">智慧結算建議（最少轉帳次數）</h2>
              <p className="surface-subtitle">
                所有幣別已依匯率換算為 {group.baseCurrency}，自動抵銷循環債務
              </p>
            </div>
            <span className="pill pill-brand num">共 {transfers.length} 筆轉帳</span>
          </div>

          <div className="surface-body">
            {transfers.length === 0 ? (
              <div className="empty-state" style={{ padding: "28px 16px" }}>
                <CheckCircle2 size={36} color="var(--positive)" />
                <h3>所有帳目已完全結清</h3>
                <p>目前沒有任何未結清的款項。</p>
              </div>
            ) : (
              <div className="transfer-list">
                {transfers.map((t, idx) => (
                  <div key={`${t.fromMemberId}-${t.toMemberId}`} className="transfer-card">
                    <div className="transfer-flow">
                      <span>{t.fromMemberName}</span>
                      <span className="transfer-arrow">
                        <ArrowRight size={16} />
                      </span>
                      <span>{t.toMemberName}</span>
                    </div>
                    <div className="transfer-right">
                      <span className="transfer-amount num">
                        {formatMoney(t.amountBase, group.baseCurrency)}
                      </span>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={settlingIdx === idx}
                        onClick={() => handleRecordTransfer(t, idx)}
                      >
                        <Check size={14} />
                        {settlingIdx === idx ? "記錄中..." : "標記已還款"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Manual partial/custom repayment */}
        <section className="surface">
          <div className="surface-header">
            <div>
              <h2 className="surface-title">手動記錄還款轉帳</h2>
              <p className="surface-subtitle">若成員只先還部分金額或私下轉帳，可在此登錄</p>
            </div>
          </div>
          <form className="surface-body" onSubmit={handleCustomRepayment}>
            <div className="form-grid">
              <div className="field">
                <label className="label" htmlFor="repay-from">
                  付款方（還錢的人）
                </label>
                <select
                  id="repay-from"
                  className="select"
                  value={fromId}
                  onChange={(e) => setFromId(e.target.value)}
                >
                  {group.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="repay-to">
                  收款方（收錢的人）
                </label>
                <select
                  id="repay-to"
                  className="select"
                  value={toId}
                  onChange={(e) => setToId(e.target.value)}
                >
                  {group.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="repay-amount">
                  還款金額（{group.baseCurrency}）
                </label>
                <input
                  id="repay-amount"
                  type="number"
                  step="any"
                  min="0"
                  className="input num"
                  placeholder="0"
                  value={customAmount}
                  onChange={(e) => setCustomAmount(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="repay-note">
                  備註（選填）
                </label>
                <input
                  id="repay-note"
                  className="input"
                  placeholder="例如：LINE Pay 轉帳"
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                />
              </div>
            </div>
            <div style={{ marginTop: 14, display: "flex", justifyContent: "flex-end" }}>
              <button
                type="submit"
                className="btn btn-secondary"
                disabled={submittingCustom || group.members.length < 2}
              >
                <Send size={14} />
                {submittingCustom ? "儲存中..." : "記錄還款"}
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Right column: Member balances + Share & Export */}
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <section className="surface">
          <div className="surface-header">
            <div>
              <h2 className="surface-title">各成員淨收支總覽</h2>
              <p className="surface-subtitle">正數代表應收回款項，負數代表尚須支付</p>
            </div>
          </div>
          <div className="surface-body">
            {balances.map((b) => {
              const pct = Math.min(100, (Math.abs(b.netBalanceBase) / maxAbsBalance) * 100);
              const isPos = b.netBalanceBase > 0.01;
              const isNeg = b.netBalanceBase < -0.01;
              return (
                <div key={b.memberId} className="balance-row">
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span className="avatar" style={{ background: b.avatarColor }}>
                      {b.memberName.slice(0, 1)}
                    </span>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{b.memberName}</div>
                      <div style={{ fontSize: 11.5, color: "var(--ink-muted)" }} className="num">
                        代墊 {formatMoney(b.totalPaidBase, group.baseCurrency)} · 消費{" "}
                        {formatMoney(b.totalOwedBase, group.baseCurrency)}
                      </div>
                    </div>
                  </div>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{
                        width: `${pct}%`,
                        background: isPos
                          ? "var(--positive)"
                          : isNeg
                            ? "var(--negative)"
                            : "var(--ink-muted)",
                      }}
                    />
                  </div>
                  <div
                    className={`num ${isPos ? "balance-positive" : isNeg ? "balance-negative" : "balance-zero"}`}
                    style={{ textAlign: "right", minWidth: 92 }}
                  >
                    {isPos
                      ? `應收 ${formatMoney(b.netBalanceBase, group.baseCurrency)}`
                      : isNeg
                        ? `應付 ${formatMoney(Math.abs(b.netBalanceBase), group.baseCurrency)}`
                        : "已結清"}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="surface">
          <div className="surface-header">
            <div>
              <h2 className="surface-title">結算摘要與資料匯出</h2>
              <p className="surface-subtitle">一鍵貼到 LINE 群組，或下載 Excel 相容 CSV 報表</p>
            </div>
          </div>
          <div className="surface-body">
            <div className="summary-box">{summaryText}</div>
            <div className="export-bar">
              <button
                id="copy-summary-btn"
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => copyToClipboard(summaryText, "已複製結算摘要，可直接貼到聊天群組！")}
              >
                <Copy size={14} />
                複製結算文字
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => copyToClipboard(shareUrl, "已複製多人協作連結！")}
              >
                <Link2 size={14} />
                複製協作連結
              </button>
              <a
                href={`/api/groups/${group.id}/export?format=csv`}
                className="btn btn-secondary btn-sm"
                style={{ textDecoration: "none" }}
              >
                <Download size={14} />
                匯出 CSV
              </a>
              <a
                href={`/api/groups/${group.id}/export?format=json`}
                className="btn btn-secondary btn-sm"
                style={{ textDecoration: "none" }}
              >
                <FileJson size={14} />
                匯出 JSON
              </a>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
