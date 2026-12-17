import { NextResponse } from "next/server";
import { apiError, buildGroupPayload } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { formatMoney } from "@/lib/constants";
import { notifyGroupMembers } from "@/lib/notifications";
import { realtimeHub } from "@/lib/realtime";
import { getGroupDetailByIdOrCode, recordSettlementPayment } from "@/lib/repository";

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
    const fromMemberId = String(body.fromMemberId ?? "");
    const toMemberId = String(body.toMemberId ?? "");
    const amount = Number(body.amount ?? 0);

    recordSettlementPayment(existing.id, {
      fromMemberId,
      toMemberId,
      amount,
      note: body.note ? String(body.note) : undefined,
      date: body.date ? String(body.date) : undefined,
    });
    realtimeHub.broadcast(existing.id, "settlement_recorded");

    const fromName = existing.members.find((m) => m.id === fromMemberId)?.name ?? user.displayName;
    const toName = existing.members.find((m) => m.id === toMemberId)?.name ?? "成員";
    notifyGroupMembers({
      groupId: existing.id,
      shareCode: existing.shareCode,
      actorUserId: user.id,
      type: "settlement",
      title: `${existing.name} · 還款紀錄`,
      body: `${fromName} 已還款 ${formatMoney(amount, existing.baseCurrency)} 給 ${toName}`,
    });

    return NextResponse.json(buildGroupPayload(existing.id), { status: 201 });
  } catch (err) {
    return apiError(err, 400);
  }
}
