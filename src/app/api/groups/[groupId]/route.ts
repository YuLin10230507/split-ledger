import { NextResponse } from "next/server";
import { apiError, buildGroupPayload } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { realtimeHub } from "@/lib/realtime";
import { deleteGroup, getGroupDetailByIdOrCode, updateGroupMeta } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ groupId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    const { groupId } = await context.params;
    const payload = buildGroupPayload(groupId);
    if (!payload) {
      return NextResponse.json({ error: "找不到此分帳群組" }, { status: 404 });
    }
    return NextResponse.json(payload);
  } catch (err) {
    return apiError(err, 500);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    const { groupId } = await context.params;
    const existing = getGroupDetailByIdOrCode(groupId);
    if (!existing) {
      return NextResponse.json({ error: "找不到此分帳群組" }, { status: 404 });
    }
    const body = await request.json();
    updateGroupMeta(existing.id, {
      name: body.name,
      description: body.description,
      mode: body.mode,
      baseCurrency: body.baseCurrency,
    });
    realtimeHub.broadcast(existing.id, "group_updated");
    return NextResponse.json(buildGroupPayload(existing.id));
  } catch (err) {
    return apiError(err, 400);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    const { groupId } = await context.params;
    const existing = getGroupDetailByIdOrCode(groupId);
    if (!existing) {
      return NextResponse.json({ error: "找不到此分帳群組" }, { status: 404 });
    }
    deleteGroup(existing.id);
    realtimeHub.broadcast(existing.id, "group_deleted");
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err, 400);
  }
}
