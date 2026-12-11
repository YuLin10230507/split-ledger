import { NextResponse } from "next/server";
import { apiError, buildGroupPayload } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { realtimeHub } from "@/lib/realtime";
import { getGroupDetailByIdOrCode, upsertGroupRate } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ groupId: string }> };

export async function PUT(request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    const { groupId } = await context.params;
    const existing = getGroupDetailByIdOrCode(groupId);
    if (!existing) return NextResponse.json({ error: "找不到此群組" }, { status: 404 });

    const body = await request.json();
    upsertGroupRate(existing.id, String(body.currency ?? ""), Number(body.rateToBase));
    realtimeHub.broadcast(existing.id, "rate_updated");
    return NextResponse.json(buildGroupPayload(existing.id));
  } catch (err) {
    return apiError(err, 400);
  }
}
