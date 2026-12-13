import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { realtimeHub } from "@/lib/realtime";
import {
  recallDirectMessage,
  toggleDirectMessageReaction,
} from "@/lib/social";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ friendUserId: string; messageId: string }> };

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    }
    const { friendUserId, messageId } = await context.params;
    const message = recallDirectMessage(user.id, friendUserId, messageId);

    realtimeHub.broadcastUser(friendUserId, "dm_recalled", {
      fromUserId: user.id,
      messageId: message.id,
    });
    realtimeHub.broadcastUser(user.id, "dm_recalled", {
      friendUserId,
      messageId: message.id,
    });

    return NextResponse.json({ message });
  } catch (err) {
    return apiError(err, 400);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    }
    const { friendUserId, messageId } = await context.params;
    const body = await request.json();
    const action = String(body.action ?? "");

    if (action === "recall") {
      const message = recallDirectMessage(user.id, friendUserId, messageId);
      realtimeHub.broadcastUser(friendUserId, "dm_recalled", {
        fromUserId: user.id,
        messageId: message.id,
      });
      realtimeHub.broadcastUser(user.id, "dm_recalled", {
        friendUserId,
        messageId: message.id,
      });
      return NextResponse.json({ message });
    }

    if (action === "reaction") {
      const emoji = String(body.emoji ?? "");
      const message = toggleDirectMessageReaction(user.id, friendUserId, messageId, emoji);
      realtimeHub.broadcastUser(friendUserId, "dm_updated", {
        fromUserId: user.id,
        messageId: message.id,
      });
      realtimeHub.broadcastUser(user.id, "dm_updated", {
        friendUserId,
        messageId: message.id,
      });
      return NextResponse.json({ message });
    }

    return NextResponse.json({ error: "不支援的操作類型" }, { status: 400 });
  } catch (err) {
    return apiError(err, 400);
  }
}
