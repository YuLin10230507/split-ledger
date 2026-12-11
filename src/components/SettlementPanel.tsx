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
import { formatMemberName, formatMoney } from "@/lib/constants";
import { buildSettlementSummaryText } from "@/lib/export-utils";
import type { GroupDetail, MemberBalance, SettlementTransfer, UserProfile } from "@/lib/types";

interface SettlementPanelProps {
  group: GroupDetail;
  currentUser: UserProfile | null;
  balances: MemberBalance[];
  transfers: SettlementTransfer[];
  shareUrl: string;
  onUpdated: (payload: unknown) => void;
  onToast: (msg: string) => void;
}

export function SettlementPanel({
  group,
  currentUser,
  balances,
  transfers,
  shareUrl,
  onUpdated,
  onToast,
}: SettlementPanelProps) {
  const memberById = useMemo(
    () => new Map(group.members.map((m) => [m.id, m])),
    [group.members]
  );
  const labelOf = (memberId: string, fallback: string) => {
    const m = memberById.get(memberId);
    return m ? formatMemberName(m, currentUser) : fallback;
  };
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
            <h2 className="surface-title">結算建議</h2>
            <span className="pill pill-brand num">{transfers.length} 筆</span>
          </div>

          <div className="surface-body">
            {transfers.length === 0 ? (
              <div className="empty-state" style={{ padding: "26px 16px" }}>
                <CheckCircle2 size={34} color="var(--positive)" />
                <h3>已全部結清</h3>
              </div>
            ) : (
              <div className="transfer-list">
                {transfers.map((t, idx) => (
                  <div key={`${t.fromMemberId}-${t.toMemberId}`} className="transfer-card">
                    <div className="transfer-flow">
                      <span>{labelOf(t.fromMemberId, t.fromMemberName)}</span>
                      <span className="transfer-arrow">
                        <ArrowRight size={16} />
                      </span>
                      <span>{labelOf(t.toMemberId, t.toMemberName)}</span>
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
                        {settlingIdx === idx ? "..." : "已還款"}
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
            <h2 className="surface-title">記錄還款</h2>
          </div>
          <form className="surface-body" onSubmit={handleCustomRepayment}>
            <div className="form-grid">
              <div className="field">
                <label className="label" htmlFor="repay-from">
                  付款人
                </label>
                <select
                  id="repay-from"
                  className="select"
                  value={fromId}
                  onChange={(e) => setFromId(e.target.value)}
                >
                  {group.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {formatMemberName(m, currentUser)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="repay-to">
                  收款人
                </label>
                <select
                  id="repay-to"
                  className="select"
                  value={toId}
                  onChange={(e) => setToId(e.target.value)}
                >
                  {group.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {formatMemberName(m, currentUser)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="repay-amount">
                  金額（{group.baseCurrency}）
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
                  備註
                </label>
                <input
                  id="repay-note"
                  className="input"
                  placeholder="選填"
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
            <h2 className="surface-title">成員餘額</h2>
          </div>
          <div className="surface-body">
            {balances.map((b) => {
              const pct = Math.min(100, (Math.abs(b.netBalanceBase) / maxAbsBalance) * 100);
              const isPos = b.netBalanceBase > 0.01;
              const isNeg = b.netBalanceBase < -0.01;
              const member = memberById.get(b.memberId);
              const displayLabel = labelOf(b.memberId, b.memberName);
              return (
                <div key={b.memberId} className="balance-row">
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span className="avatar" style={{ background: b.avatarColor, overflow: "hidden" }}>
                      {member?.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={member.avatarUrl}
                          alt={displayLabel}
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      ) : (
                        displayLabel.slice(0, 1)
                      )}
                    </span>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{displayLabel}</div>
                      <div style={{ fontSize: 11.5, color: "var(--ink-muted)" }} className="num">
                        付 {formatMoney(b.totalPaidBase, group.baseCurrency)} · 攤{" "}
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
                      ? `收 ${formatMoney(b.netBalanceBase, group.baseCurrency)}`
                      : isNeg
                        ? `付 ${formatMoney(Math.abs(b.netBalanceBase), group.baseCurrency)}`
                        : "已結清"}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="surface">
          <div className="surface-header">
            <h2 className="surface-title">分享與匯出</h2>
          </div>
          <div className="surface-body">
            <div className="summary-box">{summaryText}</div>
            <div className="export-bar">
              <button
                id="copy-summary-btn"
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => copyToClipboard(summaryText, "已複製結算摘要")}
              >
                <Copy size={14} />
                複製摘要
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => copyToClipboard(shareUrl, "已複製連結")}
              >
                <Link2 size={14} />
                複製連結
              </button>
              <a
                href={`/api/groups/${group.id}/export?format=csv`}
                className="btn btn-secondary btn-sm"
                style={{ textDecoration: "none" }}
              >
                <Download size={14} />
                CSV
              </a>
              <a
                href={`/api/groups/${group.id}/export?format=json`}
                className="btn btn-secondary btn-sm"
                style={{ textDecoration: "none" }}
              >
                <FileJson size={14} />
                JSON
              </a>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
