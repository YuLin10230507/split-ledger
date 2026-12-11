import { NextResponse } from "next/server";
import { apiError, buildGroupPayload } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { realtimeHub } from "@/lib/realtime";
import { deleteExpense, getGroupDetailByIdOrCode, updateExpense } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ groupId: string; expenseId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    const { groupId, expenseId } = await context.params;
    const existing = getGroupDetailByIdOrCode(groupId);
    if (!existing) return NextResponse.json({ error: "找不到此群組" }, { status: 404 });

    const body = await request.json();
    updateExpense(existing.id, expenseId, {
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
    realtimeHub.broadcast(existing.id, "expense_updated");
    return NextResponse.json(buildGroupPayload(existing.id));
  } catch (err) {
    return apiError(err, 400);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    const { groupId, expenseId } = await context.params;
    const existing = getGroupDetailByIdOrCode(groupId);
    if (!existing) return NextResponse.json({ error: "找不到此群組" }, { status: 404 });

    deleteExpense(existing.id, expenseId);
    realtimeHub.broadcast(existing.id, "expense_deleted");
    return NextResponse.json(buildGroupPayload(existing.id));
  } catch (err) {
    return apiError(err, 400);
  }
}
