import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { markFriendRequestNotificationsRead, notifyUser } from "@/lib/notifications";
import { realtimeHub } from "@/lib/realtime";
import {
  getSocialOverview,
  removeFriendship,
  respondToFriendRequest,
  sendFriendRequest,
} from "@/lib/social";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({
        authenticated: false,
        friends: [],
        incomingRequests: [],
        outgoingRequests: [],
        totalUnreadMessages: 0,
        totalPendingRequests: 0,
      });
    }
    return NextResponse.json({
      authenticated: true,
      ...getSocialOverview(user.id),
    });
  } catch (err) {
    return apiError(err, 500);
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "請先登入帳號才能新增好友" }, { status: 401 });
    }
    const body = await request.json();
    const query = String(body.query ?? body.handle ?? body.email ?? "").trim();
    const result = sendFriendRequest(user.id, query);

    if (result.status === "accepted") {
      realtimeHub.broadcastUser(result.targetUserId, "friend_accepted", {
        byUserId: user.id,
        byName: user.displayName,
      });
      realtimeHub.broadcastUser(user.id, "friend_accepted", {
        targetUserId: result.targetUserId,
      });
      markFriendRequestNotificationsRead(user.id, result.targetUserId);
      notifyUser({
        userId: result.targetUserId,
        type: "friend_accepted",
        title: "好友邀請已通過",
        body: `${user.displayName} 已接受你的好友邀請，現在可以開始私訊！`,
        url: "/",
        friendUserId: user.id,
      });
    } else {
      realtimeHub.broadcastUser(result.targetUserId, "friend_request", {
        fromUserId: user.id,
        fromName: user.displayName,
      });
      realtimeHub.broadcastUser(user.id, "friend_updated");
      notifyUser({
        userId: result.targetUserId,
        type: "friend_request",
        title: "新好友邀請",
        body: `${user.displayName}（${user.handle}）向你送出了好友邀請`,
        url: "/",
        friendUserId: user.id,
      });
    }

    return NextResponse.json(
      {
        authenticated: true,
        result,
        ...getSocialOverview(user.id),
      },
      { status: 201 }
    );
  } catch (err) {
    return apiError(err, 400);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    }
    const body = await request.json();
    const friendshipId = String(body.friendshipId ?? "");
    const action = body.action === "accept" ? "accept" : body.action === "decline" ? "decline" : null;
    if (!friendshipId || !action) {
      return NextResponse.json({ error: "缺少邀請資訊或操作類型" }, { status: 400 });
    }

    const res = respondToFriendRequest(user.id, friendshipId, action);
    markFriendRequestNotificationsRead(user.id, res.otherUserId);
    const eventType = res.status === "accepted" ? "friend_accepted" : "friend_updated";
    realtimeHub.broadcastUser(res.otherUserId, eventType, {
      byUserId: user.id,
      byName: user.displayName,
    });
    realtimeHub.broadcastUser(user.id, eventType);

    if (res.status === "accepted") {
      notifyUser({
        userId: res.otherUserId,
        type: "friend_accepted",
        title: "好友邀請已通過",
        body: `${user.displayName} 已接受你的好友邀請，現在可以開始私訊！`,
        url: "/",
        friendUserId: user.id,
      });
    }

    return NextResponse.json({
      authenticated: true,
      ...getSocialOverview(user.id),
    });
  } catch (err) {
    return apiError(err, 400);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id") ?? "";
    if (!id) return NextResponse.json({ error: "缺少好友 ID" }, { status: 400 });

    const { otherUserId } = removeFriendship(user.id, id);
    realtimeHub.broadcastUser(otherUserId, "friend_updated");
    realtimeHub.broadcastUser(user.id, "friend_updated");

    return NextResponse.json({
      authenticated: true,
      ...getSocialOverview(user.id),
    });
  } catch (err) {
    return apiError(err, 400);
  }
}
