import { NextResponse } from "next/server";
import { apiError, buildGroupPayload } from "@/lib/api-helpers";
import { realtimeHub } from "@/lib/realtime";
import { getGroupDetailByIdOrCode, removeMember } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ groupId: string; memberId: string }> };

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { groupId, memberId } = await context.params;
    const existing = getGroupDetailByIdOrCode(groupId);
    if (!existing) return NextResponse.json({ error: "找不到此群組" }, { status: 404 });

    removeMember(existing.id, memberId);
    realtimeHub.broadcast(existing.id, "member_removed");
    return NextResponse.json(buildGroupPayload(existing.id));
  } catch (err) {
    return apiError(err, 400);
  }
}
