"use client";

import { useState } from "react";
import { CalendarClock, Play, Plus, Trash2 } from "lucide-react";
import {
  CATEGORIES,
  CURRENCIES,
  formatMoney,
  FREQUENCY_LABELS,
  SPLIT_TYPE_LABELS,
} from "@/lib/constants";
import type {
  ExpenseCategory,
  GroupDetail,
  RecurringFrequency,
  SplitType,
} from "@/lib/types";

interface RecurringPanelProps {
  group: GroupDetail;
  onUpdated: (payload: unknown) => void;
  onToast: (msg: string) => void;
}

type RecurringSplitType = Exclude<SplitType, "itemized">;

export function RecurringPanel({ group, onUpdated, onToast }: RecurringPanelProps) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("rent");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(group.baseCurrency);
  const [payerId, setPayerId] = useState(group.members[0]?.id ?? "");
  const [frequency, setFrequency] = useState<RecurringFrequency>("monthly");
  const [nextDueDate, setNextDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [splitType, setSplitType] = useState<RecurringSplitType>("equal");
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

  const memberNameMap = new Map(group.members.map((m) => [m.id, m.name]));

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!title.trim() || Number(amount) <= 0) {
      setError("請輸入固定帳單名稱與大於 0 的金額");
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
          payerId,
          splitType,
          splitConfig: numericConfig,
          participantIds: group.members.map((m) => m.id),
          frequency,
          nextDueDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "新增固定帳單失敗");
        return;
      }
      setTitle("");
      setAmount("");
      onUpdated(data);
      onToast("已新增固定帳單模板");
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
        onToast("已刪除固定帳單模板");
      }
    } finally {
      setBusyRuleId(null);
    }
  };

  return (
    <div className="two-col-grid">
      <section className="surface">
        <div className="surface-header">
          <div>
            <h2 className="surface-title">定期固定開銷模板</h2>
            <p className="surface-subtitle">
              適合室友房租、水電網路與情侶訂閱服務，一鍵產生本期分攤帳單
            </p>
          </div>
          <span className="pill num">{group.recurringRules.length} 個模板</span>
        </div>

        <div className="surface-body">
          {group.recurringRules.length === 0 ? (
            <div className="empty-state" style={{ padding: "32px 16px" }}>
              <CalendarClock size={34} />
              <h3>尚未建立固定開銷</h3>
              <p>在右側新增每月房租、水電費或串流訂閱模板，之後每月點一下即可自動記帳。</p>
            </div>
          ) : (
            <div className="recurring-list">
              {group.recurringRules.map((rule) => (
                <div key={rule.id} className="recurring-card">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong>{rule.title}</strong>
                      <span className="pill pill-brand">{FREQUENCY_LABELS[rule.frequency]}</span>
                      <span className="pill">{SPLIT_TYPE_LABELS[rule.splitType].label}</span>
                    </div>
                    <div className="expense-sub num">
                      代墊：{memberNameMap.get(rule.payerId) ?? "未知"} · 下期日：{rule.nextDueDate} ·{" "}
                      {CATEGORIES[rule.category]?.label}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span className="num" style={{ fontWeight: 700, fontSize: 16 }}>
                      {formatMoney(rule.amount, rule.currency)}
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busyRuleId === rule.id}
                      onClick={() => handleTrigger(rule.id, rule.title)}
                    >
                      <Play size={13} />
                      產生本期帳單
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
        <div className="surface-header">
          <div>
            <h2 className="surface-title">新增固定開銷模板</h2>
            <p className="surface-subtitle">設定分攤方式與週期，隨時一鍵入帳</p>
          </div>
        </div>
        <form className="surface-body" onSubmit={handleCreateRule}>
          {error && (
            <div className="error-banner" style={{ marginBottom: 14 }}>
              {error}
            </div>
          )}
          <div className="form-grid">
            <div className="field field-full">
              <label className="label" htmlFor="rec-title">
                帳單名稱
              </label>
              <input
                id="rec-title"
                className="input"
                placeholder="例如：每月房租、光世代網路、Netflix"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="label" htmlFor="rec-amount">
                固定金額
              </label>
              <input
                id="rec-amount"
                type="number"
                step="any"
                min="0"
                className="input num"
                placeholder="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="label" htmlFor="rec-currency">
                幣別
              </label>
              <select
                id="rec-currency"
                className="select"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>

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
              <label className="label" htmlFor="rec-payer">
                固定代墊人
              </label>
              <select
                id="rec-payer"
                className="select"
                value={payerId}
                onChange={(e) => setPayerId(e.target.value)}
              >
                {group.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label className="label" htmlFor="rec-freq">
                週期頻率
              </label>
              <select
                id="rec-freq"
                className="select"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
              >
                {(Object.keys(FREQUENCY_LABELS) as RecurringFrequency[]).map((f) => (
                  <option key={f} value={f}>
                    {FREQUENCY_LABELS[f]}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label className="label" htmlFor="rec-date">
                下次出帳日期
              </label>
              <input
                id="rec-date"
                type="date"
                className="input num"
                value={nextDueDate}
                onChange={(e) => setNextDueDate(e.target.value)}
              />
            </div>

            <div className="field field-full">
              <label className="label" htmlFor="rec-split-type">
                分攤方式
              </label>
              <select
                id="rec-split-type"
                className="select"
                value={splitType}
                onChange={(e) => setSplitType(e.target.value as RecurringSplitType)}
              >
                <option value="equal">平均分攤（全體成員）</option>
                <option value="percent">比例（% — 例如房租 55% / 45%）</option>
                <option value="shares">份數 / 權重</option>
                <option value="exact">指定固定金額</option>
              </select>
            </div>
          </div>

          {splitType !== "equal" && (
            <div style={{ marginTop: 12 }}>
              <span className="helper">
                {splitType === "percent"
                  ? "請輸入各成員百分比（總和須為 100）"
                  : splitType === "shares"
                    ? "請輸入各成員權重份數"
                    : `請輸入各成員分攤金額（總和須等於 ${amount || 0}）`}
              </span>
              {group.members.map((m) => (
                <div key={m.id} className="split-input-row" style={{ gridTemplateColumns: "1fr 130px" }}>
                  <span>{m.name}</span>
                  <input
                    type="number"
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

          <div style={{ marginTop: 16, display: "flex", justifyContent: "flex-end" }}>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <Plus size={15} />
              {submitting ? "新增中..." : "儲存固定開銷"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
