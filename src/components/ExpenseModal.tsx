"use client";

import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  CATEGORIES,
  CURRENCIES,
  formatMemberName,
  formatMoney,
  getDefaultExchangeRate,
  isCurrentUserMember,
  SPLIT_TYPE_LABELS,
} from "@/lib/constants";
import { computeExpenseSplits } from "@/lib/split-engine";
import type {
  Expense,
  ExpenseCategory,
  ExpenseItem,
  GroupDetail,
  SplitType,
  UserProfile,
} from "@/lib/types";

interface ExpenseModalProps {
  group: GroupDetail;
  currentUser: UserProfile | null;
  editingExpense?: Expense | null;
  onClose: () => void;
  onSaved: (payload: unknown) => void;
}

export function ExpenseModal({
  group,
  currentUser,
  editingExpense,
  onClose,
  onSaved,
}: ExpenseModalProps) {
  const defaultMemberIds = group.members.map((m) => m.id);
  const selfMember = group.members.find((m) => isCurrentUserMember(m, currentUser));
  const [title, setTitle] = useState(editingExpense?.title ?? "");
  const [category, setCategory] = useState<ExpenseCategory>(
    editingExpense?.category ?? (group.mode === "living" ? "utilities" : "food")
  );
  const [currency, setCurrency] = useState(editingExpense?.currency ?? group.baseCurrency);

  const getRateFor = (code: string) => {
    if (code === group.baseCurrency) return 1;
    const locked = group.rates.find((r) => r.currency === code);
    if (locked) return locked.rateToBase;
    return getDefaultExchangeRate(code, group.baseCurrency);
  };

  const [exchangeRate, setExchangeRate] = useState<string>(
    String(editingExpense?.exchangeRate ?? getRateFor(editingExpense?.currency ?? group.baseCurrency))
  );
  const [amount, setAmount] = useState<string>(
    editingExpense ? String(editingExpense.amount) : ""
  );
  const [payerId, setPayerId] = useState(
    editingExpense?.payerId ?? selfMember?.id ?? group.members[0]?.id ?? ""
  );
  const [expenseDate, setExpenseDate] = useState(
    editingExpense?.expenseDate ?? new Date().toISOString().slice(0, 10)
  );
  const [note, setNote] = useState(editingExpense?.note ?? "");

  const [splitType, setSplitType] = useState<SplitType>(
    editingExpense?.splitType ?? "equal"
  );
  const [participantIds, setParticipantIds] = useState<string[]>(
    editingExpense && editingExpense.splitType === "equal"
      ? editingExpense.splits.map((s) => s.memberId)
      : defaultMemberIds
  );

  const initialSplitValues = (): Record<string, string> => {
    const map: Record<string, string> = {};
    for (const m of group.members) {
      const existing = editingExpense?.splits.find((s) => s.memberId === m.id);
      if (existing && editingExpense?.splitType !== "equal" && editingExpense?.splitType !== "itemized") {
        map[m.id] = String(existing.shareValue);
      } else {
        map[m.id] = "";
      }
    }
    return map;
  };
  const [splitValues, setSplitValues] = useState<Record<string, string>>(initialSplitValues);

  const [serviceFeeRate, setServiceFeeRate] = useState<string>(
    String(editingExpense?.serviceFeeRate ?? (group.mode === "dining" ? 10 : 0))
  );
  const [items, setItems] = useState<ExpenseItem[]>(
    editingExpense && editingExpense.items.length > 0
      ? editingExpense.items.map((it) => ({ ...it, consumerIds: [...it.consumerIds] }))
      : [{ name: "", amount: 0, consumerIds: [...defaultMemberIds] }]
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleCurrencyChange = (nextCode: string) => {
    setCurrency(nextCode);
    setExchangeRate(String(getRateFor(nextCode)));
  };

  const handleSplitTypeChange = (nextType: SplitType) => {
    setSplitType(nextType);
    if (nextType === "percent") {
      const n = group.members.length;
      if (n > 0) {
        const base = Math.floor((10000 / n)) / 100;
        const next: Record<string, string> = {};
        let acc = 0;
        group.members.forEach((m, i) => {
          const val = i === n - 1 ? Number((100 - acc).toFixed(2)) : base;
          acc += val;
          next[m.id] = String(val);
        });
        setSplitValues(next);
      }
    } else if (nextType === "shares") {
      const next: Record<string, string> = {};
      group.members.forEach((m) => {
        next[m.id] = "1";
      });
      setSplitValues(next);
    } else if (nextType === "exact") {
      const total = Number(amount) || 0;
      const n = group.members.length;
      const next: Record<string, string> = {};
      if (total > 0 && n > 0) {
        const each = Number((total / n).toFixed(2));
        group.members.forEach((m, i) => {
          next[m.id] =
            i === n - 1
              ? String(Number((total - each * (n - 1)).toFixed(2)))
              : String(each);
        });
      } else {
        group.members.forEach((m) => {
          next[m.id] = "";
        });
      }
      setSplitValues(next);
    }
  };

  const toggleParticipant = (id: string) => {
    setParticipantIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const updateItem = (idx: number, patch: Partial<ExpenseItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const toggleItemConsumer = (idx: number, memberId: string) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const exists = it.consumerIds.includes(memberId);
        return {
          ...it,
          consumerIds: exists
            ? it.consumerIds.filter((c) => c !== memberId)
            : [...it.consumerIds, memberId],
        };
      })
    );
  };

  const numericSplitValues = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(splitValues)) {
      const num = Number(v);
      if (Number.isFinite(num) && num > 0) out[k] = num;
    }
    return out;
  }, [splitValues]);

  // Real-time preview of calculated split
  const preview = useMemo(() => {
    try {
      const rate = currency === group.baseCurrency ? 1 : Number(exchangeRate) || 1;
      const computed = computeExpenseSplits({
        amount: Number(amount) || 0,
        exchangeRate: rate,
        splitType,
        participantIds,
        splitValues: numericSplitValues,
        items,
        serviceFeeRate: Number(serviceFeeRate) || 0,
      });
      return { ok: true as const, data: computed };
    } catch (err) {
      return {
        ok: false as const,
        message: err instanceof Error ? err.message : "請確認分攤欄位",
      };
    }
  }, [
    amount,
    currency,
    exchangeRate,
    group.baseCurrency,
    items,
    numericSplitValues,
    participantIds,
    serviceFeeRate,
    splitType,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!title.trim()) {
      setError("請輸入支出項目名稱");
      return;
    }
    if (!preview.ok) {
      setError(preview.message);
      return;
    }

    setSubmitting(true);
    try {
      const url = editingExpense
        ? `/api/groups/${group.id}/expenses/${editingExpense.id}`
        : `/api/groups/${group.id}/expenses`;
      const method = editingExpense ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          category,
          amount: splitType === "itemized" ? preview.data.amount : Number(amount),
          currency,
          exchangeRate: currency === group.baseCurrency ? 1 : Number(exchangeRate) || 1,
          payerId,
          splitType,
          participantIds,
          splitValues: numericSplitValues,
          items: splitType === "itemized" ? items : [],
          serviceFeeRate: splitType === "itemized" ? Number(serviceFeeRate) || 0 : 0,
          expenseDate,
          note: note.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "儲存失敗");
        return;
      }
      onSaved(data);
    } catch {
      setError("網路連線異常，請重試");
    } finally {
      setSubmitting(false);
    }
  };

  const memberNameMap = new Map(
    group.members.map((m) => [m.id, formatMemberName(m, currentUser)])
  );

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="sheet-grabber" />
        <form onSubmit={handleSubmit}>
          <div className="modal-header ios-action-header">
            <div style={{ justifySelf: "start" }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: "6px 10px" }}
                onClick={onClose}
              >
                取消
              </button>
            </div>
            <h2 id="expense-modal-title">{editingExpense ? "編輯支出" : "記一筆"}</h2>
            <div style={{ justifySelf: "end" }}>
              <button
                id="expense-submit-btn"
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={submitting || !preview.ok}
              >
                {submitting ? "儲存中..." : editingExpense ? "儲存" : "確定"}
              </button>
            </div>
          </div>

          <div className="modal-body">
            {error && <div className="error-banner">{error}</div>}

            {/* Row 1: Title */}
            <div className="field">
              <label className="label" htmlFor="exp-title">
                項目
              </label>
              <input
                id="exp-title"
                className="input"
                placeholder="晚餐、車票、電費..."
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
            </div>

            {/* Row 2: Category + Date on one row */}
            <div className="expense-row-2col">
              <div className="field">
                <label className="label" htmlFor="exp-category">
                  分類
                </label>
                <select
                  id="exp-category"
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
                <label className="label" htmlFor="exp-date">
                  日期
                </label>
                <input
                  id="exp-date"
                  type="date"
                  className="input num"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                />
              </div>
            </div>

            {/* Row 3: Payer + Currency + Amount on one row */}
            <div className={splitType === "itemized" ? "expense-row-2col" : "expense-row-3col"}>
              <div className="field">
                <label className="label" htmlFor="exp-payer">
                  付款人
                </label>
                <select
                  id="exp-payer"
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
                <label className="label" htmlFor="exp-currency">
                  幣別
                </label>
                <select
                  id="exp-currency"
                  className="select num"
                  value={currency}
                  onChange={(e) => handleCurrencyChange(e.target.value)}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </select>
              </div>

              {splitType !== "itemized" && (
                <div className="field">
                  <label className="label" htmlFor="exp-amount">
                    金額
                  </label>
                  <input
                    id="exp-amount"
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
              )}
            </div>

            {currency !== group.baseCurrency && (
              <div className="field">
                <label className="label" htmlFor="exp-rate">
                  匯率（1 {currency} → {group.baseCurrency}）
                </label>
                <input
                  id="exp-rate"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  className="input num"
                  value={exchangeRate}
                  onChange={(e) => setExchangeRate(e.target.value)}
                />
              </div>
            )}

            {/* Split Type Selector */}
            <div className="field">
              <label className="label">分攤方式</label>
              <div className="segmented">
                {(Object.keys(SPLIT_TYPE_LABELS) as SplitType[]).map((st) => (
                  <button
                    key={st}
                    id={`split-type-${st}`}
                    type="button"
                    className={`segmented-btn ${splitType === st ? "active" : ""}`}
                    onClick={() => handleSplitTypeChange(st)}
                  >
                    {SPLIT_TYPE_LABELS[st].label}
                  </button>
                ))}
              </div>
            </div>

            {/* Mode-specific Split UI */}
            {splitType === "equal" && (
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
                    const label = memberNameMap.get(m.id) ?? m.name;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`member-chip ${selected ? "selected" : ""}`}
                        onClick={() => toggleParticipant(m.id)}
                      >
                        <span className="avatar avatar-sm" style={{ background: m.avatarColor }}>
                          {label.slice(0, 1)}
                        </span>
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {(splitType === "exact" || splitType === "percent" || splitType === "shares") && (
              <div className="field">
                <span className="label">
                  {splitType === "exact"
                    ? `輸入每人分攤金額（${currency}）`
                    : splitType === "percent"
                      ? "輸入每人分攤百分比（總和 100%）"
                      : "輸入每人份數 / 權重"}
                </span>
                <div>
                  {group.members.map((m) => {
                    const label = memberNameMap.get(m.id) ?? m.name;
                    const owed = preview.ok
                      ? preview.data.splits.find((s) => s.memberId === m.id)?.owedAmount ?? 0
                      : 0;
                    return (
                      <div key={m.id} className="split-input-row">
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span className="avatar avatar-sm" style={{ background: m.avatarColor }}>
                            {label.slice(0, 1)}
                          </span>
                          <span>{label}</span>
                        </div>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          className="input num"
                          placeholder={splitType === "shares" ? "1" : "0"}
                          value={splitValues[m.id] ?? ""}
                          onChange={(e) =>
                            setSplitValues((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                        />
                        <div className="num" style={{ textAlign: "right", fontSize: 13, color: "var(--ink-secondary)" }}>
                          {formatMoney(owed, currency)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {splitType === "itemized" && (
              <div className="field">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                  <span className="label">消費品項明細</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <label htmlFor="exp-service-fee" className="helper">
                      服務費 / 稅率 (%)
                    </label>
                    <input
                      id="exp-service-fee"
                      type="number"
                      step="any"
                      min="0"
                      className="input num"
                      style={{ width: 76, padding: "5px 8px" }}
                      value={serviceFeeRate}
                      onChange={(e) => setServiceFeeRate(e.target.value)}
                    />
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {items.map((item, idx) => (
                    <div key={idx} className="itemized-card">
                      <div className="itemized-top">
                        <input
                          className="input"
                          placeholder={`品項 #${idx + 1}（例如：和牛拼盤）`}
                          value={item.name}
                          onChange={(e) => updateItem(idx, { name: e.target.value })}
                        />
                        <input
                          type="number"
                          step="any"
                          min="0"
                          className="input num"
                          placeholder={`金額 (${currency})`}
                          value={item.amount || ""}
                          onChange={(e) => updateItem(idx, { amount: Number(e.target.value) || 0 })}
                        />
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          disabled={items.length <= 1}
                          onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label="刪除品項"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <div className="chip-grid">
                        {group.members.map((m) => {
                          const checked = item.consumerIds.includes(m.id);
                          return (
                            <button
                              key={m.id}
                              type="button"
                              className={`member-chip ${checked ? "selected" : ""}`}
                              style={{ padding: "4px 9px", fontSize: 12 }}
                              onClick={() => toggleItemConsumer(idx, m.id)}
                            >
                              {memberNameMap.get(m.id)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ alignSelf: "flex-start", marginTop: 4 }}
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      { name: "", amount: 0, consumerIds: [...defaultMemberIds] },
                    ])
                  }
                >
                  <Plus size={14} />
                  新增品項
                </button>
              </div>
            )}

            {/* Live Calculation Preview */}
            <div className="preview-strip">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong>即時分攤試算</strong>
                {preview.ok ? (
                  <span className="num" style={{ fontWeight: 600, color: "var(--brand)" }}>
                    總計 {formatMoney(preview.data.amount, currency)}
                    {currency !== group.baseCurrency &&
                      ` ≈ ${formatMoney(preview.data.baseAmount, group.baseCurrency)}`}
                  </span>
                ) : (
                  <span style={{ color: "var(--negative)", fontSize: 12.5 }}>{preview.message}</span>
                )}
              </div>
              {preview.ok && (
                <div className="expense-splits-preview">
                  {preview.data.splits.map((sp) => (
                    <span key={sp.memberId} className="split-mini-tag num">
                      {memberNameMap.get(sp.memberId)}：{formatMoney(sp.owedAmount, currency)}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="field">
              <label className="label" htmlFor="exp-note">
                備註（選填）
              </label>
              <input
                id="exp-note"
                className="input"
                placeholder="選填..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
