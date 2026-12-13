"use client";

import { useState } from "react";
import { CalendarClock, Check, Play, Trash2 } from "lucide-react";
import {
  CATEGORIES,
  CURRENCIES,
  formatMemberName,
  formatMoney,
  FREQUENCY_LABELS,
  SPLIT_TYPE_LABELS,
} from "@/lib/constants";
import type {
  ExpenseCategory,
  GroupDetail,
  RecurringFrequency,
  SplitType,
  UserProfile,
} from "@/lib/types";

interface RecurringPanelProps {
  group: GroupDetail;
  currentUser: UserProfile | null;
  onUpdated: (payload: unknown) => void;
  onToast: (msg: string) => void;
}

type RecurringSplitType = Exclude<SplitType, "itemized">;
const RECURRING_SPLIT_TYPES: RecurringSplitType[] = ["equal", "exact", "percent", "shares"];

export function RecurringPanel({ group, currentUser, onUpdated, onToast }: RecurringPanelProps) {
  const defaultMemberIds = group.members.map((m) => m.id);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("rent");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(group.baseCurrency);
  const [payerId, setPayerId] = useState(group.members[0]?.id ?? "");
  const [frequency, setFrequency] = useState<RecurringFrequency>("monthly");
  const [nextDueDate, setNextDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [splitType, setSplitType] = useState<RecurringSplitType>("equal");
  const [participantIds, setParticipantIds] = useState<string[]>(defaultMemberIds);
  const [splitConfig, setSplitConfig] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    group.members.forEach((m) => {
      out[m.id] = "";
    });
    return out;
  });
  const [submitting, setSubmitting] = useState(false);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const memberNameMap = new Map(
    group.members.map((m) => [m.id, formatMemberName(m, currentUser)])
  );

  const toggleParticipant = (memberId: string) => {
    setParticipantIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!title.trim() || Number(amount) <= 0) {
      setError("請輸入固定支出項目與大於 0 的金額");
      return;
    }

    const activeParticipants =
      splitType === "equal" ? participantIds : group.members.map((m) => m.id);
    if (activeParticipants.length === 0) {
      setError("請至少選擇一位分攤成員");
      return;
    }

    const numericConfig: Record<string, number> = {};
    if (splitType !== "equal") {
      for (const [k, v] of Object.entries(splitConfig)) {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) numericConfig[k] = n;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/groups/${group.id}/recurring`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          category,
          amount: Number(amount),
          currency,
          payerId: payerId || group.members[0]?.id,
          splitType,
          splitConfig: numericConfig,
          participantIds: activeParticipants,
          frequency,
          nextDueDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "新增固定支出失敗");
        return;
      }
      setTitle("");
      setAmount("");
      onUpdated(data);
      onToast("已新增固定支出模板");
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrigger = async (ruleId: string, ruleTitle: string) => {
    setBusyRuleId(ruleId);
    try {
      const res = await fetch(`/api/groups/${group.id}/recurring/${ruleId}`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "產生帳單失敗");
        return;
      }
      onUpdated(data);
      onToast(`已產生「${ruleTitle}」本期支出並推進下期日期`);
    } finally {
      setBusyRuleId(null);
    }
  };

  const handleDelete = async (ruleId: string) => {
    setBusyRuleId(ruleId);
    try {
      const res = await fetch(`/api/groups/${group.id}/recurring/${ruleId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok) {
        onUpdated(data);
        onToast("已刪除固定支出模板");
      }
    } finally {
      setBusyRuleId(null);
    }
  };

  return (
    <div className="two-col-grid">
      <section className="surface">
        <div className="surface-header">
          <h2 className="surface-title">固定開銷</h2>
          <span className="pill num">{group.recurringRules.length} 個</span>
        </div>

        <div className="surface-body">
          {group.recurringRules.length === 0 ? (
            <div className="empty-state" style={{ padding: "24px 16px" }}>
              <CalendarClock size={30} />
              <h3>尚無固定開銷</h3>
            </div>
          ) : (
            <div className="recurring-list">
              {group.recurringRules.map((rule) => (
                <div key={rule.id} className="recurring-card">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong>{rule.title}</strong>
                      <span className="pill pill-brand">{FREQUENCY_LABELS[rule.frequency]}</span>
                      {rule.splitType !== "equal" && (
                        <span className="pill">{SPLIT_TYPE_LABELS[rule.splitType].label}</span>
                      )}
                    </div>
                    <div className="expense-sub num">
                      {memberNameMap.get(rule.payerId) ?? "未知"} 付 · {rule.nextDueDate}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="num" style={{ fontWeight: 700, fontSize: 15 }}>
                      {formatMoney(rule.amount, rule.currency)}
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busyRuleId === rule.id}
                      onClick={() => handleTrigger(rule.id, rule.title)}
                    >
                      <Play size={13} />
                      記帳
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      disabled={busyRuleId === rule.id}
                      onClick={() => handleDelete(rule.id)}
                      aria-label="刪除模板"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="surface">
        <form onSubmit={handleCreateRule}>
          <div className="surface-header">
            <h2 className="surface-title">新增固定開銷</h2>
            <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
              {submitting ? "儲存中..." : "確定"}
            </button>
          </div>

          <div className="surface-body recurring-form-stack">
            {error && <div className="error-banner">{error}</div>}

            {/* Row 1: Title (matches 記一筆) */}
            <div className="field">
              <label className="label" htmlFor="rec-title">
                項目
              </label>
              <input
                id="rec-title"
                className="input"
                placeholder="房租、水電、Netflix..."
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            {/* Row 2: Category + Next Due Date on one row (matches 記一筆) */}
            <div className="expense-row-2col">
              <div className="field">
                <label className="label" htmlFor="rec-category">
                  分類
                </label>
                <select
                  id="rec-category"
                  className="select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                >
                  {(Object.keys(CATEGORIES) as ExpenseCategory[]).map((c) => (
                    <option key={c} value={c}>
                      {CATEGORIES[c].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label className="label" htmlFor="rec-date">
                  下次出帳日
                </label>
                <input
                  id="rec-date"
                  type="date"
                  className="input num"
                  value={nextDueDate}
                  onChange={(e) => setNextDueDate(e.target.value)}
                />
              </div>
            </div>

            {/* Row 3: Payer + Currency + Amount on one row (matches 記一筆) */}
            <div className="expense-row-3col">
              <div className="field">
                <label className="label" htmlFor="rec-payer">
                  付款人
                </label>
                <select
                  id="rec-payer"
                  className="select"
                  value={payerId}
                  onChange={(e) => setPayerId(e.target.value)}
                >
                  {group.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {memberNameMap.get(m.id)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label className="label" htmlFor="rec-currency">
                  幣別
                </label>
                <select
                  id="rec-currency"
                  className="select num"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label className="label" htmlFor="rec-amount">
                  金額
                </label>
                <input
                  id="rec-amount"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  className="input num"
                  placeholder="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
            </div>

            {/* Row 4: Frequency segmented control */}
            <div className="field">
              <label className="label">週期頻率</label>
              <div className="segmented">
                {(Object.keys(FREQUENCY_LABELS) as RecurringFrequency[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={`segmented-btn ${frequency === f ? "active" : ""}`}
                    onClick={() => setFrequency(f)}
                  >
                    {FREQUENCY_LABELS[f]}
                  </button>
                ))}
              </div>
            </div>

            {/* Row 5: Split type segmented control (matches 記一筆) */}
            <div className="field">
              <label className="label">分攤方式</label>
              <div className="segmented">
                {RECURRING_SPLIT_TYPES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`segmented-btn ${splitType === st ? "active" : ""}`}
                    onClick={() => setSplitType(st)}
                  >
                    {SPLIT_TYPE_LABELS[st].label}
                  </button>
                ))}
              </div>
            </div>

            {/* Row 6: Participants or split values (matches 記一筆) */}
            {splitType === "equal" ? (
              <div className="field">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span className="label">選擇分攤成員</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() =>
                      setParticipantIds(
                        participantIds.length === group.members.length ? [] : defaultMemberIds
                      )
                    }
                  >
                    {participantIds.length === group.members.length ? "取消全選" : "全選"}
                  </button>
                </div>
                <div className="chip-grid">
                  {group.members.map((m) => {
                    const selected = participantIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`member-chip ${selected ? "selected" : ""}`}
                        onClick={() => toggleParticipant(m.id)}
                      >
                        {selected && <Check size={13} />}
                        <span>{memberNameMap.get(m.id)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="field">
                <span className="helper">
                  {splitType === "percent"
                    ? "各成員百分比（總和須為 100）"
                    : splitType === "shares"
                      ? "各成員權重份數"
                      : `各成員固定金額（總和須等於 ${amount || 0}）`}
                </span>
                {group.members.map((m) => (
                  <div
                    key={m.id}
                    className="split-input-row"
                    style={{ gridTemplateColumns: "1fr 120px" }}
                  >
                    <span>{memberNameMap.get(m.id)}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      className="input num"
                      placeholder="0"
                      value={splitConfig[m.id] ?? ""}
                      onChange={(e) =>
                        setSplitConfig((prev) => ({ ...prev, [m.id]: e.target.value }))
                      }
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}
