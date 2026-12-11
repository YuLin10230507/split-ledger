import crypto from "node:crypto";
import { AVATAR_PALETTE, getDefaultExchangeRate } from "./constants";
import { getDb, runInTransaction } from "./db";
import { computeExpenseSplits } from "./split-engine";
import type {
  Expense,
  ExpenseCategory,
  ExpenseItem,
  ExpenseSplit,
  Friend,
  GroupDetail,
  GroupMode,
  GroupRate,
  GroupSummary,
  Member,
  RecurringFrequency,
  RecurringRule,
  SplitType,
} from "./types";

const SHARE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateShareCode(): string {
  const bytes = crypto.randomBytes(6);
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += SHARE_ALPHABET[bytes[i] % SHARE_ALPHABET.length];
  }
  return out;
}

function advanceDate(isoDate: string, frequency: RecurringFrequency): string {
  const parts = isoDate.split("-").map(Number);
  const d = new Date(Date.UTC(parts[0], (parts[1] || 1) - 1, parts[2] || 1));
  if (frequency === "weekly") {
    d.setUTCDate(d.getUTCDate() + 7);
  } else if (frequency === "quarterly") {
    d.setUTCMonth(d.getUTCMonth() + 3);
  } else {
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return d.toISOString().slice(0, 10);
}

let seeded = false;

export function ensureSeeded(): void {
  if (seeded) return;
  const db = getDb();
  const row = db.prepare("SELECT COUNT(*) as count FROM groups").get() as { count: number };
  if (row.count > 0) {
    seeded = true;
    return;
  }

  // Seed 3 realistic demo groups showcasing all 3 user scenarios
  // 1. Travel group (multi-currency JPY + TWD)
  const tokyo = createGroup({
    name: "東京五天四夜自由行",
    mode: "travel",
    baseCurrency: "TWD",
    description: "秋葉原、淺草、河口湖五日行，日圓以鎖定匯率 0.215 換算台幣結算",
    memberNames: ["林志明", "陳怡君", "張書豪", "王語彤"],
  });
  upsertGroupRate(tokyo.id, "JPY", 0.215);
  const [t1, t2, t3, t4] = tokyo.members;

  createExpense(tokyo.id, {
    title: "新宿格拉斯麗飯店（四晚）",
    category: "lodging",
    amount: 148000,
    currency: "JPY",
    exchangeRate: 0.215,
    payerId: t1.id,
    splitType: "equal",
    participantIds: [t1.id, t2.id, t3.id, t4.id],
    expenseDate: "2026-12-04",
    note: "雙人房兩間，含早餐",
  });

  createExpense(tokyo.id, {
    title: "成田特快 N'EX 來回車票",
    category: "transport",
    amount: 20000,
    currency: "JPY",
    exchangeRate: 0.215,
    payerId: t2.id,
    splitType: "equal",
    participantIds: [t1.id, t2.id, t3.id, t4.id],
    expenseDate: "2026-12-04",
    note: "四人套票刷卡",
  });

  createExpense(tokyo.id, {
    title: "築地市場海鮮丼與玉子燒",
    category: "food",
    amount: 13600,
    currency: "JPY",
    exchangeRate: 0.215,
    payerId: t3.id,
    splitType: "exact",
    splitValues: {
      [t1.id]: 3800,
      [t2.id]: 3200,
      [t3.id]: 3600,
      [t4.id]: 3000,
    },
    expenseDate: "2026-12-05",
    note: "各自點不同價位海膽丼",
  });

  createExpense(tokyo.id, {
    title: "河口湖包車一日遊",
    category: "transport",
    amount: 9600,
    currency: "TWD",
    exchangeRate: 1,
    payerId: t4.id,
    splitType: "equal",
    participantIds: [t1.id, t2.id, t3.id, t4.id],
    expenseDate: "2026-12-06",
    note: "台灣旅行社預訂刷台幣",
  });

  createExpense(tokyo.id, {
    title: "澀谷居酒屋慶功宴",
    category: "food",
    amount: 22400,
    currency: "JPY",
    exchangeRate: 0.215,
    payerId: t2.id,
    splitType: "shares",
    splitValues: {
      [t1.id]: 2,
      [t2.id]: 1,
      [t3.id]: 2,
      [t4.id]: 1,
    },
    expenseDate: "2026-12-07",
    note: "有喝酒的人算 2 份、喝軟飲算 1 份",
  });

  // 2. Roommates / Couple recurring living group
  const apartment = createGroup({
    name: "信義區合租公寓",
    mode: "living",
    baseCurrency: "TWD",
    description: "室友每月固定房租（大套房 55% / 雅房 45%）與水電日用品共用帳本",
    memberNames: ["吳承翰", "許雅雯"],
  });
  const [a1, a2] = apartment.members;

  createRecurringRule(apartment.id, {
    title: "每月房屋租金",
    category: "rent",
    amount: 32000,
    currency: "TWD",
    payerId: a1.id,
    splitType: "percent",
    splitConfig: { [a1.id]: 55, [a2.id]: 45 },
    participantIds: [a1.id, a2.id],
    frequency: "monthly",
    nextDueDate: "2027-01-01",
  });

  createRecurringRule(apartment.id, {
    title: "中華電信光世代 300M",
    category: "utilities",
    amount: 1099,
    currency: "TWD",
    payerId: a2.id,
    splitType: "equal",
    splitConfig: {},
    participantIds: [a1.id, a2.id],
    frequency: "monthly",
    nextDueDate: "2027-01-05",
  });

  createRecurringRule(apartment.id, {
    title: "Netflix + Spotify 家庭方案",
    category: "subscription",
    amount: 658,
    currency: "TWD",
    payerId: a2.id,
    splitType: "equal",
    splitConfig: {},
    participantIds: [a1.id, a2.id],
    frequency: "monthly",
    nextDueDate: "2027-01-10",
  });

  createExpense(apartment.id, {
    title: "12 月房屋租金",
    category: "rent",
    amount: 32000,
    currency: "TWD",
    exchangeRate: 1,
    payerId: a1.id,
    splitType: "percent",
    splitValues: { [a1.id]: 55, [a2.id]: 45 },
    expenseDate: "2026-12-01",
    note: "大套房 55% / 雅房 45%",
  });

  createExpense(apartment.id, {
    title: "11-12 月電費帳單",
    category: "utilities",
    amount: 2480,
    currency: "TWD",
    exchangeRate: 1,
    payerId: a2.id,
    splitType: "equal",
    participantIds: [a1.id, a2.id],
    expenseDate: "2026-12-05",
    note: "台電雙月帳單",
  });

  createExpense(apartment.id, {
    title: "Costco 日用品補貨",
    category: "groceries",
    amount: 3640,
    currency: "TWD",
    exchangeRate: 1,
    payerId: a2.id,
    splitType: "equal",
    participantIds: [a1.id, a2.id],
    expenseDate: "2026-12-08",
    note: "衛生紙、洗衣精、鮮奶、燕麥",
  });

  // 3. Dining / single event with itemized splitting + 10% service fee
  const bbq = createGroup({
    name: "週五燒肉聚餐",
    mode: "dining",
    baseCurrency: "TWD",
    description: "老乾杯慶生聚餐，含依品項勾選分攤與 10% 服務費",
    memberNames: ["周柏宇", "蔡佳穎", "黃俊傑", "劉品妤"],
  });
  const [b1, b2, b3, b4] = bbq.members;

  createExpense(bbq.id, {
    title: "老乾杯燒肉主帳單",
    category: "food",
    amount: 0,
    currency: "TWD",
    exchangeRate: 1,
    payerId: b1.id,
    splitType: "itemized",
    serviceFeeRate: 10,
    items: [
      { name: "澳洲和牛豪華拼盤", amount: 2680, consumerIds: [b1.id, b2.id, b3.id, b4.id] },
      { name: "厚切牛舌（兩份）", amount: 960, consumerIds: [b1.id, b2.id, b3.id] },
      { name: "伊比利豬肋條", amount: 520, consumerIds: [b2.id, b4.id] },
      { name: "朝日生啤酒 3 杯", amount: 480, consumerIds: [b1.id, b3.id] },
      { name: "柚子氣泡飲 2 杯", amount: 260, consumerIds: [b2.id, b4.id] },
    ],
    expenseDate: "2026-12-09",
    note: "含 10% 服務費，按各自品項比例分攤",
  });

  createExpense(bbq.id, {
    title: "餐後甜點提拉米蘇蛋糕",
    category: "food",
    amount: 920,
    currency: "TWD",
    exchangeRate: 1,
    payerId: b4.id,
    splitType: "equal",
    participantIds: [b1.id, b2.id, b3.id, b4.id],
    expenseDate: "2026-12-09",
    note: "四人平分",
  });

  seeded = true;
}

export function listGroups(): GroupSummary[] {
  ensureSeeded();
  const db = getDb();
  const rows = db
    .prepare(
      `
      SELECT
        g.id,
        g.share_code,
        g.name,
        g.mode,
        g.base_currency,
        g.description,
        g.created_at,
        g.updated_at,
        (SELECT COUNT(*) FROM members m WHERE m.group_id = g.id) AS member_count,
        (SELECT COUNT(*) FROM expenses e WHERE e.group_id = g.id AND e.is_settlement = 0) AS expense_count,
        COALESCE((SELECT SUM(e.base_amount) FROM expenses e WHERE e.group_id = g.id AND e.is_settlement = 0), 0) AS total_spent_base
      FROM groups g
      ORDER BY g.updated_at DESC
    `
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    shareCode: String(r.share_code),
    name: String(r.name),
    mode: String(r.mode) as GroupMode,
    baseCurrency: String(r.base_currency),
    description: String(r.description),
    memberCount: Number(r.member_count),
    expenseCount: Number(r.expense_count),
    totalSpentBase: Number(Number(r.total_spent_base).toFixed(2)),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));
}

export function getGroupDetailByIdOrCode(idOrCode: string): GroupDetail | null {
  ensureSeeded();
  const db = getDb();
  const gRow = db
    .prepare("SELECT * FROM groups WHERE id = ? OR UPPER(share_code) = UPPER(?)")
    .get(idOrCode, idOrCode) as Record<string, unknown> | undefined;

  if (!gRow) return null;
  const groupId = String(gRow.id);

  const memberRows = db
    .prepare("SELECT * FROM members WHERE group_id = ? ORDER BY created_at ASC")
    .all(groupId) as Array<Record<string, unknown>>;

  const members: Member[] = memberRows.map((m) => ({
    id: String(m.id),
    groupId: String(m.group_id),
    name: String(m.name),
    avatarColor: String(m.avatar_color),
    createdAt: String(m.created_at),
  }));

  const rateRows = db
    .prepare("SELECT * FROM group_rates WHERE group_id = ? ORDER BY currency ASC")
    .all(groupId) as Array<Record<string, unknown>>;

  const rates: GroupRate[] = rateRows.map((r) => ({
    currency: String(r.currency),
    rateToBase: Number(r.rate_to_base),
    updatedAt: String(r.updated_at),
  }));

  const expenseRows = db
    .prepare(
      "SELECT * FROM expenses WHERE group_id = ? ORDER BY expense_date DESC, created_at DESC"
    )
    .all(groupId) as Array<Record<string, unknown>>;

  const splitRows = db
    .prepare(
      `
      SELECT s.* FROM expense_splits s
      INNER JOIN expenses e ON e.id = s.expense_id
      WHERE e.group_id = ?
    `
    )
    .all(groupId) as Array<Record<string, unknown>>;

  const splitsByExpense = new Map<string, ExpenseSplit[]>();
  for (const s of splitRows) {
    const expId = String(s.expense_id);
    const list = splitsByExpense.get(expId) ?? [];
    list.push({
      id: String(s.id),
      memberId: String(s.member_id),
      shareValue: Number(s.share_value),
      owedAmount: Number(s.owed_amount),
      owedBaseAmount: Number(s.owed_base_amount),
    });
    splitsByExpense.set(expId, list);
  }

  const itemRows = db
    .prepare(
      `
      SELECT i.* FROM expense_items i
      INNER JOIN expenses e ON e.id = i.expense_id
      WHERE e.group_id = ?
    `
    )
    .all(groupId) as Array<Record<string, unknown>>;

  const itemsByExpense = new Map<string, ExpenseItem[]>();
  for (const it of itemRows) {
    const expId = String(it.expense_id);
    const list = itemsByExpense.get(expId) ?? [];
    list.push({
      id: String(it.id),
      name: String(it.name),
      amount: Number(it.amount),
      consumerIds: JSON.parse(String(it.consumer_ids_json || "[]")),
    });
    itemsByExpense.set(expId, list);
  }

  const expenses: Expense[] = expenseRows.map((e) => ({
    id: String(e.id),
    groupId: String(e.group_id),
    title: String(e.title),
    category: String(e.category) as ExpenseCategory,
    amount: Number(e.amount),
    currency: String(e.currency),
    exchangeRate: Number(e.exchange_rate),
    baseAmount: Number(e.base_amount),
    payerId: String(e.payer_id),
    splitType: String(e.split_type) as SplitType,
    serviceFeeRate: Number(e.service_fee_rate ?? 0),
    expenseDate: String(e.expense_date),
    note: String(e.note ?? ""),
    isSettlement: Number(e.is_settlement) === 1,
    recurringId: e.recurring_id ? String(e.recurring_id) : null,
    splits: splitsByExpense.get(String(e.id)) ?? [],
    items: itemsByExpense.get(String(e.id)) ?? [],
    createdAt: String(e.created_at),
    updatedAt: String(e.updated_at),
  }));

  const recurringRows = db
    .prepare("SELECT * FROM recurring_rules WHERE group_id = ? ORDER BY next_due_date ASC")
    .all(groupId) as Array<Record<string, unknown>>;

  const recurringRules: RecurringRule[] = recurringRows.map((r) => ({
    id: String(r.id),
    groupId: String(r.group_id),
    title: String(r.title),
    category: String(r.category) as ExpenseCategory,
    amount: Number(r.amount),
    currency: String(r.currency),
    payerId: String(r.payer_id),
    splitType: String(r.split_type) as Exclude<SplitType, "itemized">,
    splitConfig: JSON.parse(String(r.split_config_json || "{}")),
    participantIds: JSON.parse(String(r.participant_ids_json || "[]")),
    frequency: String(r.frequency) as RecurringFrequency,
    nextDueDate: String(r.next_due_date),
    active: Number(r.active) === 1,
    createdAt: String(r.created_at),
  }));

  return {
    id: groupId,
    shareCode: String(gRow.share_code),
    name: String(gRow.name),
    mode: String(gRow.mode) as GroupMode,
    baseCurrency: String(gRow.base_currency),
    description: String(gRow.description ?? ""),
    createdAt: String(gRow.created_at),
    updatedAt: String(gRow.updated_at),
    members,
    rates,
    expenses,
    recurringRules,
  };
}

export function createGroup(input: {
  name: string;
  mode: GroupMode;
  baseCurrency: string;
  description?: string;
  memberNames: string[];
}): GroupDetail {
  const db = getDb();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const shareCode = generateShareCode();
  const cleanedNames = input.memberNames
    .map((n) => n.trim())
    .filter((n) => n.length > 0);
  if (!input.name.trim()) {
    throw new Error("請輸入群組名稱");
  }
  if (cleanedNames.length === 0) {
    throw new Error("請至少新增一位成員");
  }

  runInTransaction(db, () => {
    db.prepare(
      `INSERT INTO groups (id, share_code, name, mode, base_currency, description, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      shareCode,
      input.name.trim(),
      input.mode,
      input.baseCurrency.toUpperCase(),
      (input.description ?? "").trim(),
      now,
      now
    );

    const insertMember = db.prepare(
      `INSERT INTO members (id, group_id, name, avatar_color, created_at)
       VALUES (?, ?, ?, ?, ?)`
    );

    cleanedNames.forEach((name, idx) => {
      insertMember.run(
        crypto.randomUUID(),
        id,
        name,
        AVATAR_PALETTE[idx % AVATAR_PALETTE.length],
        new Date(Date.now() + idx).toISOString()
      );
    });
  });

  return getGroupDetailByIdOrCode(id)!;
}

export function updateGroupMeta(
  groupId: string,
  input: { name?: string; description?: string; mode?: GroupMode; baseCurrency?: string }
): GroupDetail {
  const db = getDb();
  const existing = getGroupDetailByIdOrCode(groupId);
  if (!existing) throw new Error("找不到此群組");

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE groups SET name = ?, description = ?, mode = ?, base_currency = ?, updated_at = ? WHERE id = ?`
  ).run(
    input.name?.trim() || existing.name,
    input.description !== undefined ? input.description.trim() : existing.description,
    input.mode ?? existing.mode,
    input.baseCurrency?.toUpperCase() || existing.baseCurrency,
    now,
    groupId
  );

  return getGroupDetailByIdOrCode(groupId)!;
}

export function deleteGroup(groupId: string): void {
  const db = getDb();
  db.prepare("DELETE FROM groups WHERE id = ?").run(groupId);
}

export function addMember(groupId: string, name: string): Member {
  const db = getDb();
  const trimmed = name.trim();
  if (!trimmed) throw new Error("成員名稱不可為空");
  const countRow = db
    .prepare("SELECT COUNT(*) as c FROM members WHERE group_id = ?")
    .get(groupId) as { c: number };
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const color = AVATAR_PALETTE[countRow.c % AVATAR_PALETTE.length];

  runInTransaction(db, () => {
    db.prepare(
      "INSERT INTO members (id, group_id, name, avatar_color, created_at) VALUES (?, ?, ?, ?, ?)"
    ).run(id, groupId, trimmed, color, now);
    db.prepare("UPDATE groups SET updated_at = ? WHERE id = ?").run(now, groupId);
  });

  return { id, groupId, name: trimmed, avatarColor: color, createdAt: now };
}

export function removeMember(groupId: string, memberId: string): void {
  const db = getDb();
  const usage = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM expenses WHERE group_id = ? AND payer_id = ?) +
        (SELECT COUNT(*) FROM expense_splits s INNER JOIN expenses e ON e.id = s.expense_id WHERE e.group_id = ? AND s.member_id = ?) +
        (SELECT COUNT(*) FROM recurring_rules WHERE group_id = ? AND payer_id = ?) AS total`
    )
    .get(groupId, memberId, groupId, memberId, groupId, memberId) as { total: number };

  if (usage.total > 0) {
    throw new Error("此成員已有相關帳目或固定帳單紀錄，請先調整或刪除相關紀錄後再移除成員");
  }

  runInTransaction(db, () => {
    db.prepare("DELETE FROM members WHERE id = ? AND group_id = ?").run(memberId, groupId);
    db.prepare("UPDATE groups SET updated_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      groupId
    );
  });
}

export function upsertGroupRate(groupId: string, currency: string, rateToBase: number): GroupRate {
  const db = getDb();
  const code = currency.toUpperCase();
  if (rateToBase <= 0 || !Number.isFinite(rateToBase)) {
    throw new Error("匯率必須為大於 0 的數字");
  }
  const now = new Date().toISOString();
  runInTransaction(db, () => {
    db.prepare(
      `INSERT INTO group_rates (group_id, currency, rate_to_base, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(group_id, currency) DO UPDATE SET rate_to_base = excluded.rate_to_base, updated_at = excluded.updated_at`
    ).run(groupId, code, rateToBase, now);
    db.prepare("UPDATE groups SET updated_at = ? WHERE id = ?").run(now, groupId);
  });
  return { currency: code, rateToBase, updatedAt: now };
}

export interface UpsertExpenseInput {
  title: string;
  category: ExpenseCategory;
  amount: number;
  currency: string;
  exchangeRate?: number;
  payerId: string;
  splitType: SplitType;
  participantIds?: string[];
  splitValues?: Record<string, number>;
  items?: ExpenseItem[];
  serviceFeeRate?: number;
  expenseDate: string;
  note?: string;
  isSettlement?: boolean;
  recurringId?: string | null;
}

export function resolveRateForCurrency(group: GroupDetail, currency: string, customRate?: number): number {
  const code = currency.toUpperCase();
  if (code === group.baseCurrency) return 1;
  if (customRate && customRate > 0) return customRate;
  const saved = group.rates.find((r) => r.currency === code);
  if (saved) return saved.rateToBase;
  return getDefaultExchangeRate(code, group.baseCurrency);
}

export function createExpense(groupId: string, input: UpsertExpenseInput): Expense {
  const db = getDb();
  const group = getGroupDetailByIdOrCode(groupId);
  if (!group) throw new Error("找不到此群組");

  const title = input.title.trim();
  if (!title) throw new Error("請輸入支出項目名稱");

  const currency = input.currency.toUpperCase();
  const exchangeRate = resolveRateForCurrency(group, currency, input.exchangeRate);

  const computed = computeExpenseSplits({
    amount: input.amount,
    exchangeRate,
    splitType: input.splitType,
    participantIds: input.participantIds,
    splitValues: input.splitValues,
    items: input.items,
    serviceFeeRate: input.serviceFeeRate,
  });

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  runInTransaction(db, () => {
    db.prepare(
      `INSERT INTO expenses (
        id, group_id, title, category, amount, currency, exchange_rate, base_amount,
        payer_id, split_type, service_fee_rate, expense_date, note, is_settlement, recurring_id,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      groupId,
      title,
      input.category || "other",
      computed.amount,
      currency,
      exchangeRate,
      computed.baseAmount,
      input.payerId,
      input.splitType,
      input.serviceFeeRate ?? 0,
      input.expenseDate || now.slice(0, 10),
      (input.note ?? "").trim(),
      input.isSettlement ? 1 : 0,
      input.recurringId ?? null,
      now,
      now
    );

    const insertSplit = db.prepare(
      `INSERT INTO expense_splits (id, expense_id, member_id, share_value, owed_amount, owed_base_amount)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const sp of computed.splits) {
      insertSplit.run(
        crypto.randomUUID(),
        id,
        sp.memberId,
        sp.shareValue,
        sp.owedAmount,
        sp.owedBaseAmount
      );
    }

    const insertItem = db.prepare(
      `INSERT INTO expense_items (id, expense_id, name, amount, consumer_ids_json)
       VALUES (?, ?, ?, ?, ?)`
    );
    for (const it of computed.items) {
      insertItem.run(
        crypto.randomUUID(),
        id,
        it.name,
        it.amount,
        JSON.stringify(it.consumerIds)
      );
    }

    db.prepare("UPDATE groups SET updated_at = ? WHERE id = ?").run(now, groupId);
  });

  const updatedGroup = getGroupDetailByIdOrCode(groupId)!;
  return updatedGroup.expenses.find((e) => e.id === id)!;
}

export function updateExpense(
  groupId: string,
  expenseId: string,
  input: UpsertExpenseInput
): Expense {
  const db = getDb();
  const group = getGroupDetailByIdOrCode(groupId);
  if (!group) throw new Error("找不到此群組");
  const existing = group.expenses.find((e) => e.id === expenseId);
  if (!existing) throw new Error("找不到此筆帳目");

  const title = input.title.trim();
  if (!title) throw new Error("請輸入支出項目名稱");

  const currency = input.currency.toUpperCase();
  const exchangeRate = resolveRateForCurrency(group, currency, input.exchangeRate);

  const computed = computeExpenseSplits({
    amount: input.amount,
    exchangeRate,
    splitType: input.splitType,
    participantIds: input.participantIds,
    splitValues: input.splitValues,
    items: input.items,
    serviceFeeRate: input.serviceFeeRate,
  });

  const now = new Date().toISOString();

  runInTransaction(db, () => {
    db.prepare(
      `UPDATE expenses SET
        title = ?, category = ?, amount = ?, currency = ?, exchange_rate = ?, base_amount = ?,
        payer_id = ?, split_type = ?, service_fee_rate = ?, expense_date = ?, note = ?, updated_at = ?
       WHERE id = ? AND group_id = ?`
    ).run(
      title,
      input.category || "other",
      computed.amount,
      currency,
      exchangeRate,
      computed.baseAmount,
      input.payerId,
      input.splitType,
      input.serviceFeeRate ?? 0,
      input.expenseDate || existing.expenseDate,
      (input.note ?? "").trim(),
      now,
      expenseId,
      groupId
    );

    db.prepare("DELETE FROM expense_splits WHERE expense_id = ?").run(expenseId);
    db.prepare("DELETE FROM expense_items WHERE expense_id = ?").run(expenseId);

    const insertSplit = db.prepare(
      `INSERT INTO expense_splits (id, expense_id, member_id, share_value, owed_amount, owed_base_amount)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const sp of computed.splits) {
      insertSplit.run(
        crypto.randomUUID(),
        expenseId,
        sp.memberId,
        sp.shareValue,
        sp.owedAmount,
        sp.owedBaseAmount
      );
    }

    const insertItem = db.prepare(
      `INSERT INTO expense_items (id, expense_id, name, amount, consumer_ids_json)
       VALUES (?, ?, ?, ?, ?)`
    );
    for (const it of computed.items) {
      insertItem.run(
        crypto.randomUUID(),
        expenseId,
        it.name,
        it.amount,
        JSON.stringify(it.consumerIds)
      );
    }

    db.prepare("UPDATE groups SET updated_at = ? WHERE id = ?").run(now, groupId);
  });

  const updatedGroup = getGroupDetailByIdOrCode(groupId)!;
  return updatedGroup.expenses.find((e) => e.id === expenseId)!;
}

export function deleteExpense(groupId: string, expenseId: string): void {
  const db = getDb();
  runInTransaction(db, () => {
    db.prepare("DELETE FROM expenses WHERE id = ? AND group_id = ?").run(expenseId, groupId);
    db.prepare("UPDATE groups SET updated_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      groupId
    );
  });
}

export function recordSettlementPayment(
  groupId: string,
  input: { fromMemberId: string; toMemberId: string; amount: number; note?: string; date?: string }
): Expense {
  const group = getGroupDetailByIdOrCode(groupId);
  if (!group) throw new Error("找不到此群組");
  const from = group.members.find((m) => m.id === input.fromMemberId);
  const to = group.members.find((m) => m.id === input.toMemberId);
  if (!from || !to) throw new Error("無效的成員");
  if (from.id === to.id) throw new Error("付款人與收款人不可相同");

  return createExpense(groupId, {
    title: `${from.name} 還款給 ${to.name}`,
    category: "other",
    amount: input.amount,
    currency: group.baseCurrency,
    exchangeRate: 1,
    payerId: from.id,
    splitType: "exact",
    splitValues: { [to.id]: input.amount },
    expenseDate: input.date || new Date().toISOString().slice(0, 10),
    note: input.note?.trim() || "結算轉帳紀錄",
    isSettlement: true,
  });
}

export function createRecurringRule(
  groupId: string,
  input: {
    title: string;
    category: ExpenseCategory;
    amount: number;
    currency: string;
    payerId: string;
    splitType: Exclude<SplitType, "itemized">;
    splitConfig: Record<string, number>;
    participantIds: string[];
    frequency: RecurringFrequency;
    nextDueDate: string;
  }
): RecurringRule {
  const db = getDb();
  if (!input.title.trim()) throw new Error("請輸入固定帳單名稱");
  if (input.amount <= 0) throw new Error("金額必須大於 0");

  // Validate split config upfront using engine
  computeExpenseSplits({
    amount: input.amount,
    exchangeRate: 1,
    splitType: input.splitType,
    participantIds: input.participantIds,
    splitValues: input.splitConfig,
  });

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  runInTransaction(db, () => {
    db.prepare(
      `INSERT INTO recurring_rules (
        id, group_id, title, category, amount, currency, payer_id,
        split_type, split_config_json, participant_ids_json, frequency, next_due_date, active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      id,
      groupId,
      input.title.trim(),
      input.category,
      input.amount,
      input.currency.toUpperCase(),
      input.payerId,
      input.splitType,
      JSON.stringify(input.splitConfig ?? {}),
      JSON.stringify(input.participantIds ?? []),
      input.frequency,
      input.nextDueDate || now.slice(0, 10),
      now
    );
    db.prepare("UPDATE groups SET updated_at = ? WHERE id = ?").run(now, groupId);
  });

  const group = getGroupDetailByIdOrCode(groupId)!;
  return group.recurringRules.find((r) => r.id === id)!;
}

export function triggerRecurringRule(groupId: string, ruleId: string): Expense {
  const db = getDb();
  const group = getGroupDetailByIdOrCode(groupId);
  if (!group) throw new Error("找不到此群組");
  const rule = group.recurringRules.find((r) => r.id === ruleId);
  if (!rule) throw new Error("找不到此固定帳單規則");

  const monthTag = rule.nextDueDate.slice(0, 7);
  const expense = createExpense(groupId, {
    title: `${rule.title}（${monthTag}）`,
    category: rule.category,
    amount: rule.amount,
    currency: rule.currency,
    payerId: rule.payerId,
    splitType: rule.splitType,
    participantIds: rule.participantIds,
    splitValues: rule.splitConfig,
    expenseDate: rule.nextDueDate,
    note: "由固定開銷模板產生",
    recurringId: rule.id,
  });

  const nextDate = advanceDate(rule.nextDueDate, rule.frequency);
  db.prepare("UPDATE recurring_rules SET next_due_date = ? WHERE id = ?").run(nextDate, rule.id);
  return expense;
}

export function deleteRecurringRule(groupId: string, ruleId: string): void {
  const db = getDb();
  runInTransaction(db, () => {
    db.prepare("DELETE FROM recurring_rules WHERE id = ? AND group_id = ?").run(ruleId, groupId);
    db.prepare("UPDATE groups SET updated_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      groupId
    );
  });
}

function ensureSeededFriends(): void {
  const db = getDb();
  const row = db.prepare("SELECT COUNT(*) as count FROM friends").get() as { count: number };
  if (row.count > 0) return;
  const now = new Date().toISOString();
  const initialFriends = [
    { name: "林志明", handle: "@ming_lin" },
    { name: "陳怡君", handle: "@yijun_c" },
    { name: "張書豪", handle: "@hao_chang" },
    { name: "王語彤", handle: "@yutong_w" },
    { name: "周柏宇", handle: "@poyu_chou" },
    { name: "蔡佳穎", handle: "@jiaying_t" },
    { name: "吳承翰", handle: "@han_wu" },
    { name: "許雅雯", handle: "@yawen_hsu" },
  ];
  const stmt = db.prepare(
    "INSERT OR IGNORE INTO friends (id, handle, name, avatar_color, created_at) VALUES (?, ?, ?, ?, ?)"
  );
  initialFriends.forEach((f, idx) => {
    stmt.run(
      crypto.randomUUID(),
      f.handle,
      f.name,
      AVATAR_PALETTE[idx % AVATAR_PALETTE.length],
      now
    );
  });
}

export function listFriends(): Friend[] {
  ensureSeeded();
  ensureSeededFriends();
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM friends ORDER BY created_at DESC, name ASC")
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    handle: String(r.handle),
    name: String(r.name),
    avatarColor: String(r.avatar_color),
    createdAt: String(r.created_at),
  }));
}

export function addFriend(input: { name: string; handle?: string }): Friend {
  ensureSeededFriends();
  const db = getDb();
  const name = input.name.trim();
  if (!name) throw new Error("請輸入好友暱稱");
  const rawHandle = (input.handle ?? "").trim();
  const handle = rawHandle
    ? rawHandle.startsWith("@")
      ? rawHandle
      : `@${rawHandle}`
    : `@friend_${crypto.randomBytes(3).toString("hex")}`;

  const existing = db
    .prepare("SELECT * FROM friends WHERE LOWER(handle) = LOWER(?)")
    .get(handle) as Record<string, unknown> | undefined;
  if (existing) {
    throw new Error(`好友帳號 ${handle} 已在你的好友名單中`);
  }

  const countRow = db.prepare("SELECT COUNT(*) as c FROM friends").get() as { c: number };
  const id = crypto.randomUUID();
  const color = AVATAR_PALETTE[countRow.c % AVATAR_PALETTE.length];
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO friends (id, handle, name, avatar_color, created_at) VALUES (?, ?, ?, ?, ?)"
  ).run(id, handle, name, color, now);

  return { id, handle, name, avatarColor: color, createdAt: now };
}

export function deleteFriend(friendId: string): void {
  const db = getDb();
  db.prepare("DELETE FROM friends WHERE id = ?").run(friendId);
}

export function joinGroupByInvite(
  idOrCode: string,
  input: { name: string; handle?: string }
): { group: GroupDetail; member: Member } {
  const group = getGroupDetailByIdOrCode(idOrCode);
  if (!group) throw new Error("找不到此邀請群組或邀請碼無效");
  const name = input.name.trim();
  if (!name) throw new Error("請輸入你的顯示名稱");

  // If a member with the exact same name already exists, reuse it instead of duplicating
  const existing = group.members.find((m) => m.name === name);
  const member = existing ?? addMember(group.id, name);

  // Also save into friend directory if not present
  try {
    const friends = listFriends();
    if (!friends.some((f) => f.name === name)) {
      addFriend({ name, handle: input.handle });
    }
  } catch {
    // Ignore duplicate handle conflicts
  }

  return { group: getGroupDetailByIdOrCode(group.id)!, member };
}

