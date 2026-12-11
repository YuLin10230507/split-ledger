import crypto from "node:crypto";
import { AVATAR_PALETTE, getDefaultExchangeRate } from "./constants";
import { getDb, runInTransaction } from "./db";
import { computeExpenseSplits } from "./split-engine";
import type {
  Expense,
  ExpenseCategory,
  ExpenseItem,
  ExpenseSplit,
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

export function ensureSeeded(): void {
  // No demo data seeded — workspace starts completely clean for real users.
}

export function listGroupsForUser(user: {
  id: string;
  displayName: string;
}): GroupSummary[] {
  ensureSeeded();
  const db = getDb();
  const normalizedName = user.displayName.trim().toLowerCase();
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
      WHERE EXISTS (
        SELECT 1 FROM members m
        WHERE m.group_id = g.id
          AND (
            m.user_id = ?
            OR (m.user_id IS NULL AND LOWER(TRIM(m.name)) = ?)
            OR (m.user_id IS NULL AND TRIM(m.name) = '我')
          )
      )
      ORDER BY g.updated_at DESC
    `
    )
    .all(user.id, normalizedName) as Array<Record<string, unknown>>;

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
    .prepare(
      `SELECT
        m.id,
        m.group_id,
        m.user_id,
        COALESCE(u.display_name, m.name) AS resolved_name,
        COALESCE(u.avatar_color, m.avatar_color) AS resolved_avatar_color,
        COALESCE(u.avatar_url, m.avatar_url) AS resolved_avatar_url,
        m.created_at
       FROM members m
       LEFT JOIN users u ON u.id = m.user_id
       WHERE m.group_id = ?
       ORDER BY m.created_at ASC`
    )
    .all(groupId) as Array<Record<string, unknown>>;

  const members: Member[] = memberRows.map((m) => ({
    id: String(m.id),
    groupId: String(m.group_id),
    userId: m.user_id ? String(m.user_id) : null,
    name: String(m.resolved_name),
    avatarColor: String(m.resolved_avatar_color),
    avatarUrl: m.resolved_avatar_url ? String(m.resolved_avatar_url) : null,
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
  members?: Array<{
    name: string;
    userId?: string | null;
    avatarUrl?: string | null;
    avatarColor?: string;
  }>;
}): GroupDetail {
  const db = getDb();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const shareCode = generateShareCode();

  const normalizedMembers: Array<{
    name: string;
    userId: string | null;
    avatarUrl: string | null;
    avatarColor?: string;
  }> = [];
  const seenNames = new Set<string>();

  if (Array.isArray(input.members) && input.members.length > 0) {
    for (const m of input.members) {
      const trimmed = String(m.name ?? "").trim();
      if (!trimmed || seenNames.has(trimmed)) continue;
      seenNames.add(trimmed);
      normalizedMembers.push({
        name: trimmed,
        userId: m.userId ?? null,
        avatarUrl: m.avatarUrl ?? null,
        avatarColor: m.avatarColor,
      });
    }
  } else {
    for (const raw of input.memberNames) {
      const trimmed = raw.trim();
      if (!trimmed || seenNames.has(trimmed)) continue;
      seenNames.add(trimmed);
      normalizedMembers.push({ name: trimmed, userId: null, avatarUrl: null });
    }
  }

  if (!input.name.trim()) {
    throw new Error("請輸入群組名稱");
  }
  if (normalizedMembers.length === 0) {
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
      `INSERT INTO members (id, group_id, user_id, name, avatar_color, avatar_url, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    normalizedMembers.forEach((m, idx) => {
      insertMember.run(
        crypto.randomUUID(),
        id,
        m.userId,
        m.name,
        m.avatarColor || AVATAR_PALETTE[idx % AVATAR_PALETTE.length],
        m.avatarUrl,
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

export function addMember(
  groupId: string,
  name: string,
  options?: { userId?: string | null; avatarUrl?: string | null; avatarColor?: string }
): Member {
  const db = getDb();
  const trimmed = name.trim();
  if (!trimmed) throw new Error("成員名稱不可為空");
  const countRow = db
    .prepare("SELECT COUNT(*) as c FROM members WHERE group_id = ?")
    .get(groupId) as { c: number };
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const color = options?.avatarColor || AVATAR_PALETTE[countRow.c % AVATAR_PALETTE.length];
  const userId = options?.userId ?? null;
  const avatarUrl = options?.avatarUrl ?? null;

  runInTransaction(db, () => {
    db.prepare(
      "INSERT INTO members (id, group_id, user_id, name, avatar_color, avatar_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(id, groupId, userId, trimmed, color, avatarUrl, now);
    db.prepare("UPDATE groups SET updated_at = ? WHERE id = ?").run(now, groupId);
  });

  return { id, groupId, userId, name: trimmed, avatarColor: color, avatarUrl, createdAt: now };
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

export function updateMember(
  groupId: string,
  memberId: string,
  input: {
    name?: string;
    userId?: string | null;
    avatarUrl?: string | null;
    avatarColor?: string;
  }
): Member {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM members WHERE id = ? AND group_id = ?")
    .get(memberId, groupId) as Record<string, unknown> | undefined;
  if (!existing) throw new Error("找不到此成員");

  const nextName = input.name !== undefined ? input.name.trim() : String(existing.name);
  if (!nextName) throw new Error("成員名稱不可為空");

  const nextUserId =
    input.userId !== undefined ? input.userId : existing.user_id ? String(existing.user_id) : null;
  const nextAvatarColor = input.avatarColor || String(existing.avatar_color);
  const nextAvatarUrl =
    input.avatarUrl !== undefined
      ? input.avatarUrl
      : existing.avatar_url
        ? String(existing.avatar_url)
        : null;

  if (nextUserId) {
    const dup = db
      .prepare("SELECT id FROM members WHERE group_id = ? AND user_id = ? AND id != ?")
      .get(groupId, nextUserId, memberId);
    if (dup) {
      throw new Error("你的帳號已綁定此群組的另一位成員");
    }
  }

  const now = new Date().toISOString();
  runInTransaction(db, () => {
    db.prepare(
      `UPDATE members
       SET name = ?, user_id = ?, avatar_color = ?, avatar_url = ?
       WHERE id = ? AND group_id = ?`
    ).run(nextName, nextUserId, nextAvatarColor, nextAvatarUrl, memberId, groupId);
    db.prepare("UPDATE groups SET updated_at = ? WHERE id = ?").run(now, groupId);
  });

  return {
    id: memberId,
    groupId,
    userId: nextUserId,
    name: nextName,
    avatarColor: nextAvatarColor,
    avatarUrl: nextAvatarUrl,
    createdAt: String(existing.created_at),
  };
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

export function joinGroupByInvite(
  idOrCode: string,
  input: {
    name: string;
    handle?: string;
    userId?: string | null;
    avatarUrl?: string | null;
    avatarColor?: string;
  }
): { group: GroupDetail; member: Member } {
  const group = getGroupDetailByIdOrCode(idOrCode);
  if (!group) throw new Error("找不到此邀請群組或邀請碼無效");
  const name = input.name.trim();
  if (!name) throw new Error("請輸入你的顯示名稱");

  // Reuse existing member by userId or case-insensitive name match
  const existing = group.members.find(
    (m) =>
      (input.userId && m.userId === input.userId) ||
      m.name.trim().toLowerCase() === name.toLowerCase()
  );

  let member: Member;
  if (existing) {
    if (!existing.userId && input.userId) {
      member = updateMember(group.id, existing.id, {
        name,
        userId: input.userId,
        avatarUrl: input.avatarUrl ?? null,
        avatarColor: input.avatarColor,
      });
    } else {
      member = existing;
    }
  } else {
    member = addMember(group.id, name, {
      userId: input.userId,
      avatarUrl: input.avatarUrl,
      avatarColor: input.avatarColor,
    });
  }

  return { group: getGroupDetailByIdOrCode(group.id)!, member };
}

