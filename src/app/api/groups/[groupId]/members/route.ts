import { NextResponse } from "next/server";
import { apiError, buildGroupPayload } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { realtimeHub } from "@/lib/realtime";
import { addMember, getGroupDetailByIdOrCode } from "@/lib/repository";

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
    addMember(existing.id, String(body.name ?? ""), {
      userId: body.userId ? String(body.userId) : undefined,
      avatarUrl: typeof body.avatarUrl === "string" ? body.avatarUrl : undefined,
      avatarColor: body.avatarColor ? String(body.avatarColor) : undefined,
    });
    realtimeHub.broadcast(existing.id, "member_added");
    return NextResponse.json(buildGroupPayload(existing.id), { status: 201 });
  } catch (err) {
    return apiError(err, 400);
  }
}
