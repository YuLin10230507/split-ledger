import { NextResponse } from "next/server";
import { apiError, buildGroupPayload } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { formatMoney } from "@/lib/constants";
import { notifyGroupMembers } from "@/lib/notifications";
import { realtimeHub } from "@/lib/realtime";
import {
  deleteRecurringRule,
  getGroupDetailByIdOrCode,
  triggerRecurringRule,
} from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ groupId: string; ruleId: string }> };

export async function POST(_request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    const { groupId, ruleId } = await context.params;
    const existing = getGroupDetailByIdOrCode(groupId);
    if (!existing) return NextResponse.json({ error: "找不到此群組" }, { status: 404 });

    const created = triggerRecurringRule(existing.id, ruleId);
    realtimeHub.broadcast(existing.id, "recurring_triggered");

    notifyGroupMembers({
      groupId: existing.id,
      shareCode: existing.shareCode,
      actorUserId: user.id,
      type: "expense",
      title: `${existing.name} · 固定支出入帳`,
      body: `${user.displayName} 已記帳「${created.title}」${formatMoney(created.amount, created.currency)}`,
    });

    return NextResponse.json(buildGroupPayload(existing.id), { status: 201 });
  } catch (err) {
    return apiError(err, 400);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    const { groupId, ruleId } = await context.params;
    const existing = getGroupDetailByIdOrCode(groupId);
    if (!existing) return NextResponse.json({ error: "找不到此群組" }, { status: 404 });

    deleteRecurringRule(existing.id, ruleId);
    realtimeHub.broadcast(existing.id, "recurring_deleted");
    return NextResponse.json(buildGroupPayload(existing.id));
  } catch (err) {
    return apiError(err, 400);
  }
}
