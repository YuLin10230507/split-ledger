import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { realtimeHub } from "@/lib/realtime";
import {
  listDirectMessages,
  markConversationRead,
  sendDirectMessage,
} from "@/lib/social";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ friendUserId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    }
    const { friendUserId } = await context.params;
    const messages = listDirectMessages(user.id, friendUserId);
    const marked = markConversationRead(user.id, friendUserId);
    if (marked > 0) {
      realtimeHub.broadcastUser(friendUserId, "dm_read", { readerId: user.id });
      realtimeHub.broadcastUser(user.id, "dm_sync", { friendUserId });
    }
    return NextResponse.json({ messages });
  } catch (err) {
    return apiError(err, 400);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    }
    const { friendUserId } = await context.params;
    const body = await request.json();
    const message = sendDirectMessage(user.id, friendUserId, String(body.body ?? ""), {
      imageUrl: typeof body.imageUrl === "string" ? body.imageUrl : null,
      replyToId: typeof body.replyToId === "string" ? body.replyToId : null,
    });

    realtimeHub.broadcastUser(friendUserId, "dm_received", {
      fromUserId: user.id,
      fromName: user.displayName,
      messageId: message.id,
      hasImage: Boolean(message.imageUrl),
    });
    realtimeHub.broadcastUser(user.id, "dm_sent", {
      friendUserId,
      messageId: message.id,
    });

    return NextResponse.json({ message }, { status: 201 });
  } catch (err) {
    return apiError(err, 400);
  }
}

export async function PATCH(_request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    }
    const { friendUserId } = await context.params;
    const marked = markConversationRead(user.id, friendUserId);
    if (marked > 0) {
      realtimeHub.broadcastUser(friendUserId, "dm_read", { readerId: user.id });
      realtimeHub.broadcastUser(user.id, "dm_sync", { friendUserId });
    }
    return NextResponse.json({ marked });
  } catch (err) {
    return apiError(err, 400);
  }
}
