import { NextResponse } from "next/server";
import { apiError, buildGroupPayload } from "@/lib/api-helpers";
import { realtimeHub } from "@/lib/realtime";
import { joinGroupByInvite } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ groupId: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const { groupId } = await context.params;
    const body = await request.json();
    const joined = joinGroupByInvite(groupId, {
      name: String(body.name ?? ""),
      handle: body.handle ? String(body.handle) : undefined,
    });
    realtimeHub.broadcast(joined.group.id, "member_joined_via_invite");
    return NextResponse.json(
      {
        ...buildGroupPayload(joined.group.id),
        joinedMember: joined.member,
      },
      { status: 201 }
    );
  } catch (err) {
    return apiError(err, 400);
  }
}
