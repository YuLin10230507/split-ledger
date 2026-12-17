export type GroupMode = "dining" | "travel" | "living";

export type SplitType = "equal" | "exact" | "percent" | "shares" | "itemized";

export type RecurringFrequency = "weekly" | "monthly" | "quarterly";

export type ExpenseCategory =
  | "food"
  | "transport"
  | "lodging"
  | "shopping"
  | "entertainment"
  | "utilities"
  | "rent"
  | "subscription"
  | "groceries"
  | "other";

export interface Member {
  id: string;
  groupId: string;
  userId?: string | null;
  name: string;
  avatarColor: string;
  avatarUrl?: string | null;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  email: string;
  provider: "email";
  displayName: string;
  handle: string;
  avatarUrl: string | null;
  avatarColor: string;
  paymentNote: string;
  defaultCurrency: string;
  themeHex: string;
  createdAt: string;
}

export interface DirectMessage {
  id: string;
  senderId: string;
  recipientId: string;
  body: string;
  imageUrl: string | null;
  replyToId: string | null;
  reactions: Record<string, string>;
  recalledAt: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface Friend {
  id: string;
  userId: string;
  handle: string;
  name: string;
  avatarUrl: string | null;
  avatarColor: string;
  paymentNote: string;
  createdAt: string;
  lastMessage: DirectMessage | null;
  unreadCount: number;
}

export interface FriendRequest {
  id: string;
  direction: "incoming" | "outgoing";
  userId: string;
  handle: string;
  name: string;
  avatarUrl: string | null;
  avatarColor: string;
  createdAt: string;
}

export interface SocialOverview {
  friends: Friend[];
  incomingRequests: FriendRequest[];
  outgoingRequests: FriendRequest[];
  totalUnreadMessages: number;
  totalPendingRequests: number;
}

export type NotificationType =
  | "dm"
  | "friend_request"
  | "friend_accepted"
  | "expense"
  | "settlement";

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  url: string;
  groupId: string | null;
  friendUserId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface GroupRate {
  currency: string;
  rateToBase: number;
  updatedAt: string;
}

export interface ExpenseSplit {
  id?: string;
  memberId: string;
  shareValue: number;
  owedAmount: number;
  owedBaseAmount: number;
}

export interface ExpenseItem {
  id?: string;
  name: string;
  amount: number;
  consumerIds: string[];
}

export interface Expense {
  id: string;
  groupId: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  currency: string;
  exchangeRate: number;
  baseAmount: number;
  payerId: string;
  splitType: SplitType;
  serviceFeeRate: number;
  expenseDate: string;
  note: string;
  isSettlement: boolean;
  recurringId: string | null;
  splits: ExpenseSplit[];
  items: ExpenseItem[];
  createdAt: string;
  updatedAt: string;
}

export interface RecurringRule {
  id: string;
  groupId: string;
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
  active: boolean;
  createdAt: string;
}

export interface GroupSummary {
  id: string;
  shareCode: string;
  name: string;
  mode: GroupMode;
  baseCurrency: string;
  description: string;
  memberCount: number;
  expenseCount: number;
  totalSpentBase: number;
  createdAt: string;
  updatedAt: string;
}

export interface GroupDetail {
  id: string;
  shareCode: string;
  name: string;
  mode: GroupMode;
  baseCurrency: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  members: Member[];
  rates: GroupRate[];
  expenses: Expense[];
  recurringRules: RecurringRule[];
}

export interface MemberBalance {
  memberId: string;
  memberName: string;
  avatarColor: string;
  totalPaidBase: number;
  totalOwedBase: number;
  settlementsPaidBase: number;
  settlementsReceivedBase: number;
  netBalanceBase: number;
}

export interface SettlementTransfer {
  fromMemberId: string;
  fromMemberName: string;
  toMemberId: string;
  toMemberName: string;
  amountBase: number;
}

export interface CategoryStat {
  category: ExpenseCategory;
  label: string;
  color: string;
  totalBase: number;
  percentage: number;
  count: number;
}

export interface TimelineStat {
  period: string;
  totalBase: number;
  count: number;
}

export interface CurrencyStat {
  currency: string;
  totalOriginal: number;
  totalBase: number;
  count: number;
}

export interface AnalyticsSummary {
  totalSpentBase: number;
  expenseCount: number;
  averagePerExpenseBase: number;
  averagePerMemberBase: number;
  byCategory: CategoryStat[];
  byTimeline: TimelineStat[];
  byCurrency: CurrencyStat[];
  memberComparison: {
    memberId: string;
    memberName: string;
    avatarColor: string;
    paidBase: number;
    consumedBase: number;
  }[];
}
