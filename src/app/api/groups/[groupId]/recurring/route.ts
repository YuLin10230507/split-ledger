import { NextResponse } from "next/server";
import { apiError, buildGroupPayload } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { realtimeHub } from "@/lib/realtime";
import { createRecurringRule, getGroupDetailByIdOrCode } from "@/lib/repository";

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
    createRecurringRule(existing.id, {
      title: String(body.title ?? ""),
      category: body.category ?? "utilities",
      amount: Number(body.amount ?? 0),
      currency: String(body.currency ?? existing.baseCurrency),
      payerId: String(body.payerId ?? ""),
      splitType: body.splitType ?? "equal",
      splitConfig: body.splitConfig ?? {},
      participantIds: Array.isArray(body.participantIds) ? body.participantIds : [],
      frequency: body.frequency ?? "monthly",
      nextDueDate: String(body.nextDueDate ?? new Date().toISOString().slice(0, 10)),
    });
    realtimeHub.broadcast(existing.id, "recurring_created");
    return NextResponse.json(buildGroupPayload(existing.id), { status: 201 });
  } catch (err) {
    return apiError(err, 400);
  }
}
