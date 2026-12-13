import { CATEGORIES } from "./constants";
import type {
  AnalyticsSummary,
  Expense,
  ExpenseCategory,
  ExpenseItem,
  ExpenseSplit,
  Member,
  MemberBalance,
  SettlementTransfer,
  SplitType,
} from "./types";

/** Convert floating currency amount to integer cents (1/100th unit) for exact arithmetic. */
export function toCents(amount: number): number {
  return Math.round(amount * 100);
}

/** Convert integer cents back to 2-decimal number. */
export function fromCents(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

/**
 * Distribute an integer total of cents across weights using the Largest Remainder Method
 * so the sum of allocations ALWAYS equals totalCents exactly.
 */
export function allocateCentsByWeights(
  totalCents: number,
  entries: { id: string; weight: number }[]
): Map<string, number> {
  const result = new Map<string, number>();
  const validEntries = entries.filter((e) => e.weight > 0);
  if (validEntries.length === 0) {
    throw new Error("至少需要一位分攤成員且權重須大於 0");
  }

  const totalWeight = validEntries.reduce((sum, e) => sum + e.weight, 0);
  const rawShares = validEntries.map((e, index) => {
    const exact = (totalCents * e.weight) / totalWeight;
    const floored = Math.floor(exact);
    return {
      id: e.id,
      index,
      floored,
      remainder: exact - floored,
    };
  });

  const allocated = rawShares.reduce((sum, r) => sum + r.floored, 0);
  const leftover = totalCents - allocated;

  // Sort descending by remainder, breaking ties deterministically by original order
  const byRemainder = [...rawShares].sort((a, b) => {
    if (Math.abs(b.remainder - a.remainder) > 1e-12) {
      return b.remainder - a.remainder;
    }
    return a.index - b.index;
  });

  for (let i = 0; i < leftover; i++) {
    byRemainder[i % byRemainder.length].floored += 1;
  }

  for (const r of rawShares) {
    result.set(r.id, r.floored);
  }
  return result;
}

export interface ComputeSplitsInput {
  amount: number;
  exchangeRate: number;
  splitType: SplitType;
  participantIds?: string[];
  /** Used for exact / percent / shares: memberId -> value */
  splitValues?: Record<string, number>;
  /** Used for itemized splits */
  items?: ExpenseItem[];
  /** Service fee / tax percentage (e.g., 10 for 10%) for itemized mode */
  serviceFeeRate?: number;
}

export interface ComputeSplitsResult {
  amount: number;
  baseAmount: number;
  splits: ExpenseSplit[];
  items: ExpenseItem[];
}

/**
 * Computes exact per-member owed amounts in both original currency and base currency.
 * Guarantees that sum(owedAmount) === amount and sum(owedBaseAmount) === baseAmount.
 */
export function computeExpenseSplits(input: ComputeSplitsInput): ComputeSplitsResult {
  const rate = input.exchangeRate > 0 ? input.exchangeRate : 1;
  let totalAmount = input.amount;
  const normalizedItems: ExpenseItem[] = [];
  const owedOriginalCents = new Map<string, number>();
  const shareValueMap = new Map<string, number>();

  if (input.splitType === "itemized") {
    const items = (input.items ?? []).filter((it) => it.amount > 0 && it.consumerIds.length > 0);
    if (items.length === 0) {
      throw new Error("依品項分攤至少需要一個金額大於 0 且有勾選成員的品項");
    }

    const subtotalCentsByMember = new Map<string, number>();
    let itemsSubtotalCents = 0;

    for (const item of items) {
      const itemCents = toCents(item.amount);
      itemsSubtotalCents += itemCents;
      const uniqueConsumers = Array.from(new Set(item.consumerIds));
      normalizedItems.push({
        name: item.name.trim() || "未命名品項",
        amount: fromCents(itemCents),
        consumerIds: uniqueConsumers,
      });

      const itemAlloc = allocateCentsByWeights(
        itemCents,
        uniqueConsumers.map((id) => ({ id, weight: 1 }))
      );
      for (const [memberId, cents] of itemAlloc.entries()) {
        subtotalCentsByMember.set(memberId, (subtotalCentsByMember.get(memberId) ?? 0) + cents);
      }
    }

    const feeRate = Math.max(0, input.serviceFeeRate ?? 0);
    const feeCents = Math.round((itemsSubtotalCents * feeRate) / 100);
    const totalCents = itemsSubtotalCents + feeCents;
    totalAmount = fromCents(totalCents);

    const memberEntries = Array.from(subtotalCentsByMember.entries()).map(([id, subCents]) => ({
      id,
      weight: subCents,
    }));

    const finalAlloc =
      feeCents > 0
        ? allocateCentsByWeights(totalCents, memberEntries)
        : new Map(subtotalCentsByMember);

    for (const [memberId, cents] of finalAlloc.entries()) {
      owedOriginalCents.set(memberId, cents);
      shareValueMap.set(memberId, fromCents(cents));
    }
  } else {
    const totalCents = toCents(totalAmount);
    if (totalCents <= 0) {
      throw new Error("支出金額必須大於 0");
    }
    totalAmount = fromCents(totalCents);

    if (input.splitType === "equal") {
      const ids = Array.from(new Set(input.participantIds ?? []));
      if (ids.length === 0) {
        throw new Error("請至少選擇一位分攤成員");
      }
      const alloc = allocateCentsByWeights(
        totalCents,
        ids.map((id) => ({ id, weight: 1 }))
      );
      for (const [id, cents] of alloc.entries()) {
        owedOriginalCents.set(id, cents);
        shareValueMap.set(id, 1);
      }
    } else if (input.splitType === "exact") {
      const values = input.splitValues ?? {};
      const entries = Object.entries(values).filter(([, v]) => v > 0);
      if (entries.length === 0) {
        throw new Error("請為至少一位成員輸入指定分攤金額");
      }
      let sumCents = 0;
      for (const [id, val] of entries) {
        const c = toCents(val);
        sumCents += c;
        owedOriginalCents.set(id, c);
        shareValueMap.set(id, fromCents(c));
      }
      if (Math.abs(sumCents - totalCents) > 1) {
        throw new Error(
          `指定金額總和（${fromCents(sumCents)}）與總支出（${fromCents(totalCents)}）不符`
        );
      }
      // Reconcile 1-cent rounding difference on the largest contributor if within 1 cent
      if (sumCents !== totalCents) {
        const [largestId] = entries.sort((a, b) => b[1] - a[1])[0];
        owedOriginalCents.set(largestId, (owedOriginalCents.get(largestId) ?? 0) + (totalCents - sumCents));
      }
    } else if (input.splitType === "percent") {
      const values = input.splitValues ?? {};
      const entries = Object.entries(values).filter(([, v]) => v > 0);
      if (entries.length === 0) {
        throw new Error("請設定成員分攤百分比");
      }
      const sumPercent = entries.reduce((sum, [, v]) => sum + v, 0);
      if (Math.abs(sumPercent - 100) > 0.05) {
        throw new Error(`分攤比例總和須為 100%，目前為 ${sumPercent.toFixed(2)}%`);
      }
      const alloc = allocateCentsByWeights(
        totalCents,
        entries.map(([id, pct]) => ({ id, weight: pct }))
      );
      for (const [id, pct] of entries) {
        owedOriginalCents.set(id, alloc.get(id) ?? 0);
        shareValueMap.set(id, Number(pct.toFixed(2)));
      }
    } else if (input.splitType === "shares") {
      const values = input.splitValues ?? {};
      const entries = Object.entries(values).filter(([, v]) => v > 0);
      if (entries.length === 0) {
        throw new Error("請設定至少一位成員的分攤份數");
      }
      const alloc = allocateCentsByWeights(
        totalCents,
        entries.map(([id, shares]) => ({ id, weight: shares }))
      );
      for (const [id, shares] of entries) {
        owedOriginalCents.set(id, alloc.get(id) ?? 0);
        shareValueMap.set(id, Number(shares.toFixed(2)));
      }
    }
  }

  // Convert total to base currency and allocate base cents proportionally so base splits sum to exact baseAmount
  const baseTotalCents = toCents(totalAmount * rate);
  const weightEntries = Array.from(owedOriginalCents.entries()).map(([id, origCents]) => ({
    id,
    weight: origCents,
  }));
  const baseAlloc = allocateCentsByWeights(baseTotalCents, weightEntries);

  const splits: ExpenseSplit[] = weightEntries.map(({ id }) => ({
    memberId: id,
    shareValue: shareValueMap.get(id) ?? 0,
    owedAmount: fromCents(owedOriginalCents.get(id) ?? 0),
    owedBaseAmount: fromCents(baseAlloc.get(id) ?? 0),
  }));

  return {
    amount: totalAmount,
    baseAmount: fromCents(baseTotalCents),
    splits,
    items: normalizedItems,
  };
}

/**
 * Computes each member's net balance in the group's base currency.
 * Positive netBalanceBase => member should RECEIVE money.
 * Negative netBalanceBase => member OWES money.
 */
export function calculateMemberBalances(members: Member[], expenses: Expense[]): MemberBalance[] {
  const map = new Map<
    string,
    {
      member: Member;
      paidCents: number;
      owedCents: number;
      settlementPaidCents: number;
      settlementReceivedCents: number;
    }
  >();

  for (const m of members) {
    map.set(m.id, {
      member: m,
      paidCents: 0,
      owedCents: 0,
      settlementPaidCents: 0,
      settlementReceivedCents: 0,
    });
  }

  for (const exp of expenses) {
    const expBaseCents = toCents(exp.baseAmount);
    const payerEntry = map.get(exp.payerId);

    if (exp.isSettlement) {
      // Repayment: payer transfers money to split recipient(s)
      if (payerEntry) {
        payerEntry.settlementPaidCents += expBaseCents;
      }
      for (const sp of exp.splits) {
        const target = map.get(sp.memberId);
        if (target) {
          target.settlementReceivedCents += toCents(sp.owedBaseAmount);
        }
      }
    } else {
      if (payerEntry) {
        payerEntry.paidCents += expBaseCents;
      }
      for (const sp of exp.splits) {
        const target = map.get(sp.memberId);
        if (target) {
          target.owedCents += toCents(sp.owedBaseAmount);
        }
      }
    }
  }

  return Array.from(map.values()).map((entry) => {
    const netCents =
      entry.paidCents -
      entry.owedCents +
      entry.settlementPaidCents -
      entry.settlementReceivedCents;
    return {
      memberId: entry.member.id,
      memberName: entry.member.name,
      avatarColor: entry.member.avatarColor,
      totalPaidBase: fromCents(entry.paidCents),
      totalOwedBase: fromCents(entry.owedCents),
      settlementsPaidBase: fromCents(entry.settlementPaidCents),
      settlementsReceivedBase: fromCents(entry.settlementReceivedCents),
      netBalanceBase: fromCents(netCents),
    };
  });
}

/**
 * Smart Minimum-Transfer Settlement Algorithm:
 * 1. First eliminates exact matching creditor/debtor pairs to minimize transfer count.
 * 2. Then greedily settles the largest remaining debtor with the largest remaining creditor.
 */
export function calculateSettlements(balances: MemberBalance[]): SettlementTransfer[] {
  const creditors: { id: string; name: string; cents: number }[] = [];
  const debtors: { id: string; name: string; cents: number }[] = [];

  for (const b of balances) {
    const c = toCents(b.netBalanceBase);
    if (c > 1) {
      creditors.push({ id: b.memberId, name: b.memberName, cents: c });
    } else if (c < -1) {
      debtors.push({ id: b.memberId, name: b.memberName, cents: -c });
    }
  }

  const transfers: SettlementTransfer[] = [];

  // Pass 1: Match exact equal amounts first (reduces total transfers when subsets sum to zero)
  for (let i = debtors.length - 1; i >= 0; i--) {
    const d = debtors[i];
    const matchIdx = creditors.findIndex((c) => Math.abs(c.cents - d.cents) <= 1);
    if (matchIdx !== -1) {
      const c = creditors[matchIdx];
      const settled = Math.min(d.cents, c.cents);
      transfers.push({
        fromMemberId: d.id,
        fromMemberName: d.name,
        toMemberId: c.id,
        toMemberName: c.name,
        amountBase: fromCents(settled),
      });
      debtors.splice(i, 1);
      creditors.splice(matchIdx, 1);
    }
  }

  // Pass 2: Greedy largest-to-largest settlement
  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort((a, b) => b.cents - a.cents);
    creditors.sort((a, b) => b.cents - a.cents);

    const d = debtors[0];
    const c = creditors[0];
    const settled = Math.min(d.cents, c.cents);

    if (settled > 1) {
      transfers.push({
        fromMemberId: d.id,
        fromMemberName: d.name,
        toMemberId: c.id,
        toMemberName: c.name,
        amountBase: fromCents(settled),
      });
    }

    d.cents -= settled;
    c.cents -= settled;

    if (d.cents <= 1) debtors.shift();
    if (c.cents <= 1) creditors.shift();
  }

  return transfers;
}

/**
 * Aggregates spending analytics (excluding settlement repayments) for charts and summaries.
 */
export function calculateAnalytics(
  members: Member[],
  expenses: Expense[],
  groupMode: "dining" | "travel" | "living"
): AnalyticsSummary {
  const realExpenses = expenses.filter((e) => !e.isSettlement);
  const totalCents = realExpenses.reduce((sum, e) => sum + toCents(e.baseAmount), 0);
  const totalSpentBase = fromCents(totalCents);

  // Category aggregation
  const catMap = new Map<ExpenseCategory, { cents: number; count: number }>();
  for (const exp of realExpenses) {
    const prev = catMap.get(exp.category) ?? { cents: 0, count: 0 };
    prev.cents += toCents(exp.baseAmount);
    prev.count += 1;
    catMap.set(exp.category, prev);
  }

  const byCategory = Array.from(catMap.entries())
    .map(([category, data]) => {
      const meta = CATEGORIES[category] ?? CATEGORIES.other;
      return {
        category,
        label: meta.label,
        color: meta.color,
        totalBase: fromCents(data.cents),
        percentage: totalCents > 0 ? Number(((data.cents / totalCents) * 100).toFixed(1)) : 0,
        count: data.count,
      };
    })
    .sort((a, b) => b.totalBase - a.totalBase);

  // Timeline aggregation (by month YYYY-MM for living mode, by date YYYY-MM-DD otherwise)
  const timeMap = new Map<string, { cents: number; count: number }>();
  for (const exp of realExpenses) {
    const key = groupMode === "living" ? exp.expenseDate.slice(0, 7) : exp.expenseDate.slice(0, 10);
    const prev = timeMap.get(key) ?? { cents: 0, count: 0 };
    prev.cents += toCents(exp.baseAmount);
    prev.count += 1;
    timeMap.set(key, prev);
  }
  const byTimeline = Array.from(timeMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([period, data]) => ({
      period,
      totalBase: fromCents(data.cents),
      count: data.count,
    }));

  // Currency breakdown
  const currMap = new Map<string, { origCents: number; baseCents: number; count: number }>();
  for (const exp of realExpenses) {
    const prev = currMap.get(exp.currency) ?? { origCents: 0, baseCents: 0, count: 0 };
    prev.origCents += toCents(exp.amount);
    prev.baseCents += toCents(exp.baseAmount);
    prev.count += 1;
    currMap.set(exp.currency, prev);
  }
  const byCurrency = Array.from(currMap.entries())
    .map(([currency, data]) => ({
      currency,
      totalOriginal: fromCents(data.origCents),
      totalBase: fromCents(data.baseCents),
      count: data.count,
    }))
    .sort((a, b) => b.totalBase - a.totalBase);

  // Member paid vs consumed
  const balances = calculateMemberBalances(members, realExpenses);
  const memberComparison = balances.map((b) => ({
    memberId: b.memberId,
    memberName: b.memberName,
    avatarColor: b.avatarColor,
    paidBase: b.totalPaidBase,
    consumedBase: b.totalOwedBase,
  }));

  return {
    totalSpentBase,
    expenseCount: realExpenses.length,
    averagePerExpenseBase:
      realExpenses.length > 0 ? fromCents(Math.round(totalCents / realExpenses.length)) : 0,
    averagePerMemberBase:
      members.length > 0 ? fromCents(Math.round(totalCents / members.length)) : 0,
    byCategory,
    byTimeline,
    byCurrency,
    memberComparison,
  };
}
