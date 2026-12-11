import { NextResponse } from "next/server";
import { getGroupDetailByIdOrCode } from "./repository";
import {
  calculateAnalytics,
  calculateMemberBalances,
  calculateSettlements,
} from "./split-engine";

export function buildGroupPayload(idOrCode: string) {
  const group = getGroupDetailByIdOrCode(idOrCode);
  if (!group) return null;
  const balances = calculateMemberBalances(group.members, group.expenses);
  const settlements = calculateSettlements(balances);
  const analytics = calculateAnalytics(group.members, group.expenses, group.mode);
  return { group, balances, settlements, analytics };
}

export function apiError(error: unknown, defaultStatus = 400) {
  const message = error instanceof Error ? error.message : "操作失敗，請稍後再試";
  return NextResponse.json({ error: message }, { status: defaultStatus });
}
