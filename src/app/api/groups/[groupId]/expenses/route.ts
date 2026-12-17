import { NextResponse } from "next/server";
import { apiError, buildGroupPayload } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { formatMoney } from "@/lib/constants";
import { notifyGroupMembers } from "@/lib/notifications";
import { realtimeHub } from "@/lib/realtime";
import { createExpense, getGroupDetailByIdOrCode } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ groupId: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    const { groupId } = await context.params;
    const existing = getGroupDetailByIdOrCode(groupId);
    if (!existing) return NextResponse.json({ error: "找不到此群組" }, { status: 404 });

    const body = await request.json();
    const created = createExpense(existing.id, {
      title: String(body.title ?? ""),
      category: body.category ?? "other",
      amount: Number(body.amount ?? 0),
      currency: String(body.currency ?? existing.baseCurrency),
      exchangeRate: body.exchangeRate ? Number(body.exchangeRate) : undefined,
      payerId: String(body.payerId ?? ""),
      splitType: body.splitType ?? "equal",
      participantIds: body.participantIds,
      splitValues: body.splitValues,
      items: body.items,
      serviceFeeRate: body.serviceFeeRate ? Number(body.serviceFeeRate) : 0,
      expenseDate: String(body.expenseDate ?? new Date().toISOString().slice(0, 10)),
      note: String(body.note ?? ""),
    });
    realtimeHub.broadcast(existing.id, "expense_created");

    notifyGroupMembers({
      groupId: existing.id,
      shareCode: existing.shareCode,
      actorUserId: user.id,
      type: "expense",
      title: `${existing.name} · 新支出`,
      body: `${user.displayName} 新增「${created.title}」${formatMoney(created.amount, created.currency)}`,
    });

    return NextResponse.json(buildGroupPayload(existing.id), { status: 201 });
  } catch (err) {
    return apiError(err, 400);
  }
}
