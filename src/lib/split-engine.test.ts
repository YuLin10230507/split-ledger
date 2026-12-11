import { describe, expect, it } from "vitest";
import {
  calculateAnalytics,
  calculateMemberBalances,
  calculateSettlements,
  computeExpenseSplits,
} from "./split-engine";
import type { Expense, Member } from "./types";

const members: Member[] = [
  { id: "m1", groupId: "g1", name: "小明", avatarColor: "#1F5E4B", createdAt: "2026-12-01" },
  { id: "m2", groupId: "g1", name: "小美", avatarColor: "#B84A39", createdAt: "2026-12-01" },
  { id: "m3", groupId: "g1", name: "阿傑", avatarColor: "#3D6E8C", createdAt: "2026-12-01" },
  { id: "m4", groupId: "g1", name: "怡君", avatarColor: "#B27D2C", createdAt: "2026-12-01" },
];

describe("computeExpenseSplits", () => {
  it("splits equally with exact penny reconciliation", () => {
    const res = computeExpenseSplits({
      amount: 100,
      exchangeRate: 1,
      splitType: "equal",
      participantIds: ["m1", "m2", "m3"],
    });
    expect(res.amount).toBe(100);
    expect(res.baseAmount).toBe(100);
    const sum = res.splits.reduce((s, x) => s + x.owedAmount, 0);
    expect(Number(sum.toFixed(2))).toBe(100);
    expect(res.splits.map((x) => x.owedAmount)).toEqual([33.34, 33.33, 33.33]);
  });

  it("handles exact split amounts and multi-currency conversion accurately", () => {
    const res = computeExpenseSplits({
      amount: 10000,
      exchangeRate: 0.215,
      splitType: "exact",
      splitValues: { m1: 4000, m2: 6000 },
    });
    expect(res.baseAmount).toBe(2150);
    expect(res.splits).toEqual([
      { memberId: "m1", shareValue: 4000, owedAmount: 4000, owedBaseAmount: 860 },
      { memberId: "m2", shareValue: 6000, owedAmount: 6000, owedBaseAmount: 1290 },
    ]);
  });

  it("handles percent split and validates total equals 100%", () => {
    const res = computeExpenseSplits({
      amount: 28000,
      exchangeRate: 1,
      splitType: "percent",
      splitValues: { m1: 60, m2: 40 },
    });
    expect(res.splits.find((s) => s.memberId === "m1")?.owedBaseAmount).toBe(16800);
    expect(res.splits.find((s) => s.memberId === "m2")?.owedBaseAmount).toBe(11200);

    expect(() =>
      computeExpenseSplits({
        amount: 1000,
        exchangeRate: 1,
        splitType: "percent",
        splitValues: { m1: 50, m2: 30 },
      })
    ).toThrow(/100%/);
  });

  it("handles share/weight splits proportionally", () => {
    const res = computeExpenseSplits({
      amount: 1500,
      exchangeRate: 1,
      splitType: "shares",
      splitValues: { m1: 2, m2: 1, m3: 2 },
    });
    expect(res.splits.find((s) => s.memberId === "m1")?.owedAmount).toBe(600);
    expect(res.splits.find((s) => s.memberId === "m2")?.owedAmount).toBe(300);
    expect(res.splits.find((s) => s.memberId === "m3")?.owedAmount).toBe(600);
  });

  it("handles itemized split with 10% service fee proportionally", () => {
    const res = computeExpenseSplits({
      amount: 0,
      exchangeRate: 1,
      splitType: "itemized",
      serviceFeeRate: 10,
      items: [
        { name: "和牛拼盤", amount: 1200, consumerIds: ["m1", "m2"] },
        { name: "生啤酒", amount: 300, consumerIds: ["m1"] },
        { name: "烏龍茶", amount: 100, consumerIds: ["m2"] },
      ],
    });
    // Subtotal: m1 = 600 + 300 = 900, m2 = 600 + 100 = 700, total = 1600, +10% = 1760
    expect(res.amount).toBe(1760);
    expect(res.splits.find((s) => s.memberId === "m1")?.owedAmount).toBe(990);
    expect(res.splits.find((s) => s.memberId === "m2")?.owedAmount).toBe(770);
  });
});

describe("calculateMemberBalances & calculateSettlements", () => {
  it("minimizes transfers using exact pair matching and greedy simplification", () => {
    const expenses: Expense[] = [
      {
        id: "e1",
        groupId: "g1",
        title: "晚餐",
        category: "food",
        amount: 1200,
        currency: "TWD",
        exchangeRate: 1,
        baseAmount: 1200,
        payerId: "m1",
        splitType: "equal",
        serviceFeeRate: 0,
        expenseDate: "2026-12-01",
        note: "",
        isSettlement: false,
        recurringId: null,
        items: [],
        createdAt: "2026-12-01",
        updatedAt: "2026-12-01",
        splits: [
          { memberId: "m1", shareValue: 1, owedAmount: 300, owedBaseAmount: 300 },
          { memberId: "m2", shareValue: 1, owedAmount: 300, owedBaseAmount: 300 },
          { memberId: "m3", shareValue: 1, owedAmount: 300, owedBaseAmount: 300 },
          { memberId: "m4", shareValue: 1, owedAmount: 300, owedBaseAmount: 300 },
        ],
      },
      {
        id: "e2",
        groupId: "g1",
        title: "計程車",
        category: "transport",
        amount: 600,
        currency: "TWD",
        exchangeRate: 1,
        baseAmount: 600,
        payerId: "m2",
        splitType: "equal",
        serviceFeeRate: 0,
        expenseDate: "2026-12-01",
        note: "",
        isSettlement: false,
        recurringId: null,
        items: [],
        createdAt: "2026-12-01",
        updatedAt: "2026-12-01",
        splits: [
          { memberId: "m2", shareValue: 1, owedAmount: 300, owedBaseAmount: 300 },
          { memberId: "m3", shareValue: 1, owedAmount: 300, owedBaseAmount: 300 },
        ],
      },
    ];

    // Balances:
    // m1: paid 1200, owed 300 => +900
    // m2: paid 600, owed 600 => 0
    // m3: paid 0, owed 600 => -600
    // m4: paid 0, owed 300 => -300
    const balances = calculateMemberBalances(members, expenses);
    expect(balances.find((b) => b.memberId === "m1")?.netBalanceBase).toBe(900);
    expect(balances.find((b) => b.memberId === "m2")?.netBalanceBase).toBe(0);
    expect(balances.find((b) => b.memberId === "m3")?.netBalanceBase).toBe(-600);
    expect(balances.find((b) => b.memberId === "m4")?.netBalanceBase).toBe(-300);

    const transfers = calculateSettlements(balances);
    expect(transfers).toHaveLength(2);
    expect(transfers).toEqual([
      {
        fromMemberId: "m3",
        fromMemberName: "阿傑",
        toMemberId: "m1",
        toMemberName: "小明",
        amountBase: 600,
      },
      {
        fromMemberId: "m4",
        fromMemberName: "怡君",
        toMemberId: "m1",
        toMemberName: "小明",
        amountBase: 300,
      },
    ]);

    const analytics = calculateAnalytics(members, expenses, "dining");
    expect(analytics.totalSpentBase).toBe(1800);
    expect(analytics.byCategory[0].category).toBe("food");
  });

  it("accounts for recorded settlement repayments accurately", () => {
    const expenses: Expense[] = [
      {
        id: "e1",
        groupId: "g1",
        title: "住宿",
        category: "lodging",
        amount: 2000,
        currency: "TWD",
        exchangeRate: 1,
        baseAmount: 2000,
        payerId: "m1",
        splitType: "equal",
        serviceFeeRate: 0,
        expenseDate: "2026-12-02",
        note: "",
        isSettlement: false,
        recurringId: null,
        items: [],
        createdAt: "2026-12-02",
        updatedAt: "2026-12-02",
        splits: [
          { memberId: "m1", shareValue: 1, owedAmount: 1000, owedBaseAmount: 1000 },
          { memberId: "m2", shareValue: 1, owedAmount: 1000, owedBaseAmount: 1000 },
        ],
      },
      {
        id: "s1",
        groupId: "g1",
        title: "結算還款",
        category: "other",
        amount: 1000,
        currency: "TWD",
        exchangeRate: 1,
        baseAmount: 1000,
        payerId: "m2",
        splitType: "exact",
        serviceFeeRate: 0,
        expenseDate: "2026-12-03",
        note: "",
        isSettlement: true,
        recurringId: null,
        items: [],
        createdAt: "2026-12-03",
        updatedAt: "2026-12-03",
        splits: [{ memberId: "m1", shareValue: 1000, owedAmount: 1000, owedBaseAmount: 1000 }],
      },
    ];

    const balances = calculateMemberBalances(members.slice(0, 2), expenses);
    expect(balances.every((b) => b.netBalanceBase === 0)).toBe(true);
    expect(calculateSettlements(balances)).toHaveLength(0);
  });
});
