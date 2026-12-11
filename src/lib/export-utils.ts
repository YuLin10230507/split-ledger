import { CATEGORIES, formatMoney, SPLIT_TYPE_LABELS } from "./constants";
import type { GroupDetail, MemberBalance, SettlementTransfer } from "./types";

/**
 * Generates a clean Traditional Chinese text summary ready to paste into LINE / Messenger.
 */
export function buildSettlementSummaryText(
  group: GroupDetail,
  balances: MemberBalance[],
  transfers: SettlementTransfer[],
  shareUrl?: string
): string {
  const realExpenses = group.expenses.filter((e) => !e.isSettlement);
  const totalSpent = realExpenses.reduce((sum, e) => sum + e.baseAmount, 0);
  const lines: string[] = [];

  lines.push(`【${group.name}】分帳結算摘要`);
  lines.push(`總支出：${formatMoney(totalSpent, group.baseCurrency)}（共 ${realExpenses.length} 筆）`);
  lines.push(`結算幣別：${group.baseCurrency}`);
  lines.push("");

  lines.push("▸ 建議還款方案（最少轉帳次數）");
  if (transfers.length === 0) {
    lines.push("  所有帳目已全部結清！");
  } else {
    transfers.forEach((t, idx) => {
      lines.push(
        `  ${idx + 1}. ${t.fromMemberName} → ${t.toMemberName}：${formatMoney(t.amountBase, group.baseCurrency)}`
      );
    });
  }

  lines.push("");
  lines.push("▸ 各成員收支明細");
  for (const b of balances) {
    const status =
      b.netBalanceBase > 0.01
        ? `應收 ${formatMoney(b.netBalanceBase, group.baseCurrency)}`
        : b.netBalanceBase < -0.01
          ? `應付 ${formatMoney(Math.abs(b.netBalanceBase), group.baseCurrency)}`
          : "已結清";
    lines.push(
      `  • ${b.memberName}｜代墊 ${formatMoney(b.totalPaidBase, group.baseCurrency)}｜消費 ${formatMoney(b.totalOwedBase, group.baseCurrency)}｜${status}`
    );
  }

  if (shareUrl) {
    lines.push("");
    lines.push(`線上即時協作連結：${shareUrl}`);
  }

  return lines.join("\n");
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports all group expenses as UTF-8 BOM CSV so Excel displays Traditional Chinese properly.
 */
export function buildExpensesCsv(group: GroupDetail): string {
  const memberNameMap = new Map(group.members.map((m) => [m.id, m.name]));
  const headers = [
    "日期",
    "類型",
    "項目名稱",
    "分類",
    "付款人",
    "原幣金額",
    "幣別",
    "匯率",
    `換算金額(${group.baseCurrency})`,
    "分攤方式",
    "分攤明細",
    "備註",
  ];

  const rows = group.expenses.map((exp) => {
    const payer = memberNameMap.get(exp.payerId) ?? "未知";
    const splitSummary = exp.splits
      .map(
        (sp) =>
          `${memberNameMap.get(sp.memberId) ?? "未知"}:${formatMoney(sp.owedBaseAmount, group.baseCurrency)}`
      )
      .join(" / ");
    return [
      exp.expenseDate,
      exp.isSettlement ? "還款紀錄" : "一般支出",
      exp.title,
      exp.isSettlement ? "結算還款" : CATEGORIES[exp.category]?.label ?? exp.category,
      payer,
      exp.amount,
      exp.currency,
      exp.exchangeRate,
      exp.baseAmount,
      exp.isSettlement ? "還款" : SPLIT_TYPE_LABELS[exp.splitType]?.label ?? exp.splitType,
      splitSummary,
      exp.note,
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  // Prefix UTF-8 BOM for Microsoft Excel compatibility
  return "\uFEFF" + [headers.map(escapeCsvCell).join(","), ...rows].join("\r\n");
}
