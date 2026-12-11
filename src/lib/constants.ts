import type { ExpenseCategory, GroupMode, RecurringFrequency, SplitType } from "./types";

export interface CurrencyMeta {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
  /** Approximate reference rate to TWD (1 unit of currency = X TWD) */
  refToTwd: number;
}

export const CURRENCIES: CurrencyMeta[] = [
  { code: "TWD", name: "新台幣", symbol: "NT$", decimals: 0, refToTwd: 1 },
  { code: "JPY", name: "日圓", symbol: "¥", decimals: 0, refToTwd: 0.215 },
  { code: "USD", name: "美元", symbol: "$", decimals: 2, refToTwd: 32.2 },
  { code: "EUR", name: "歐元", symbol: "€", decimals: 2, refToTwd: 34.8 },
  { code: "KRW", name: "韓元", symbol: "₩", decimals: 0, refToTwd: 0.0235 },
  { code: "HKD", name: "港幣", symbol: "HK$", decimals: 2, refToTwd: 4.13 },
  { code: "THB", name: "泰銖", symbol: "฿", decimals: 2, refToTwd: 0.94 },
  { code: "GBP", name: "英鎊", symbol: "£", decimals: 2, refToTwd: 40.9 },
  { code: "SGD", name: "新加坡幣", symbol: "S$", decimals: 2, refToTwd: 24.1 },
  { code: "AUD", name: "澳幣", symbol: "A$", decimals: 2, refToTwd: 21.2 },
  { code: "CNY", name: "人民幣", symbol: "¥", decimals: 2, refToTwd: 4.45 },
];

export const CURRENCY_MAP = new Map(CURRENCIES.map((c) => [c.code, c]));

export function getDefaultExchangeRate(fromCurrency: string, baseCurrency: string): number {
  if (fromCurrency === baseCurrency) return 1;
  const from = CURRENCY_MAP.get(fromCurrency);
  const base = CURRENCY_MAP.get(baseCurrency);
  if (!from || !base) return 1;
  return Number((from.refToTwd / base.refToTwd).toFixed(6));
}

export function formatMoney(amount: number, currencyCode: string, options?: { showSign?: boolean }): string {
  const meta = CURRENCY_MAP.get(currencyCode);
  const symbol = meta?.symbol ?? `${currencyCode} `;
  const decimals = meta ? meta.decimals : 2;
  const absVal = Math.abs(amount);
  const rounded = decimals === 0 ? Math.round(absVal) : Number(absVal.toFixed(decimals));
  const formatted = rounded.toLocaleString("zh-TW", {
    minimumFractionDigits: decimals === 0 ? 0 : Math.abs(rounded - Math.round(rounded)) < 0.001 ? 0 : decimals,
    maximumFractionDigits: decimals,
  });
  if (amount < -0.004) return `-${symbol}${formatted}`;
  if (options?.showSign && amount > 0.004) return `+${symbol}${formatted}`;
  return `${symbol}${formatted}`;
}

export const GROUP_MODES: Record<
  GroupMode,
  { label: string; shortLabel: string; description: string; defaultCategories: ExpenseCategory[] }
> = {
  dining: {
    label: "聚餐與活動",
    shortLabel: "聚餐活動",
    description: "朋友聚餐、KTV、派對快速拆帳，支援依品項與服務費分攤",
    defaultCategories: ["food", "entertainment", "transport", "other"],
  },
  travel: {
    label: "團體旅遊",
    shortLabel: "團體旅遊",
    description: "多日跨國旅行記帳，內建多幣別鎖定匯率與最少轉帳結算",
    defaultCategories: ["food", "transport", "lodging", "shopping", "entertainment", "other"],
  },
  living: {
    label: "室友與日常",
    shortLabel: "室友日常",
    description: "室友、情侶每月房租、水電網路與固定帳單週期分攤",
    defaultCategories: ["rent", "utilities", "groceries", "subscription", "food", "other"],
  },
};

export const CATEGORIES: Record<ExpenseCategory, { label: string; color: string }> = {
  food: { label: "餐飲美食", color: "#B0755F" },
  transport: { label: "交通移動", color: "#5E7B8A" },
  lodging: { label: "住宿飯店", color: "#7B6E8C" },
  shopping: { label: "購物採買", color: "#A88B57" },
  entertainment: { label: "娛樂門票", color: "#9C6776" },
  rent: { label: "房租管理", color: "#557468" },
  utilities: { label: "水電瓦斯", color: "#5B837D" },
  groceries: { label: "日用生鮮", color: "#778D66" },
  subscription: { label: "訂閱服務", color: "#687382" },
  other: { label: "其他支出", color: "#808480" },
};

export const SPLIT_TYPE_LABELS: Record<SplitType, { label: string; hint: string }> = {
  equal: { label: "平均分攤", hint: "由勾選的成員平均分攤總金額" },
  exact: { label: "指定金額", hint: "直接輸入每位成員各自負擔的金額" },
  percent: { label: "比例 (%)", hint: "以百分比設定各成員分攤比例，總和須為 100%" },
  shares: { label: "份數 / 權重", hint: "按份數分配（例如大人 2 份、小孩 1 份）" },
  itemized: { label: "依品項勾選", hint: "逐項輸入餐點或商品並勾選享用者，可附加服務費" },
};

export const FREQUENCY_LABELS: Record<RecurringFrequency, string> = {
  weekly: "每週",
  monthly: "每月",
  quarterly: "每季",
};

export const AVATAR_PALETTE = [
  "#557468",
  "#A66B5D",
  "#5B768A",
  "#9E8354",
  "#786B87",
  "#5E8279",
  "#8F6E5D",
  "#667A68",
];

export function isCurrentUserMember(
  member: { userId?: string | null; name: string } | undefined | null,
  currentUser: { id: string; displayName: string } | null | undefined
): boolean {
  if (!member || !currentUser) return false;
  if (member.userId && member.userId === currentUser.id) return true;
  return (
    !member.userId &&
    member.name.trim().toLowerCase() === currentUser.displayName.trim().toLowerCase()
  );
}

export function formatMemberName(
  member: { userId?: string | null; name: string } | undefined | null,
  currentUser: { id: string; displayName: string } | null | undefined
): string {
  if (!member) return "未知";
  if (isCurrentUserMember(member, currentUser)) return "我";
  return member.name;
}
