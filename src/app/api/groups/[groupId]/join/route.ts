import { NextResponse } from "next/server";
import { apiError, buildGroupPayload } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { realtimeHub } from "@/lib/realtime";
import { joinGroupByInvite } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ groupId: string }> };

export async function POST(_request: Request, context: RouteContext) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: "請先登入帳號再加入群組" }, { status: 401 });
    }
    const { groupId } = await context.params;
    const joined = joinGroupByInvite(groupId, {
      name: currentUser.displayName,
      handle: currentUser.handle,
      userId: currentUser.id,
      avatarUrl: currentUser.avatarUrl,
      avatarColor: currentUser.avatarColor,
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
