import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import {
  countUnreadNotifications,
  countUserPushSubscriptions,
  getVapidPublicKey,
  listUserNotifications,
  markNotificationsRead,
} from "@/lib/notifications";
import { realtimeHub } from "@/lib/realtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    }
    const notifications = listUserNotifications(user.id, 40);
    const unreadCount = countUnreadNotifications(user.id);
    const subscriptionCount = countUserPushSubscriptions(user.id);
    const vapidPublicKey = getVapidPublicKey();

    return NextResponse.json({
      notifications,
      unreadCount,
      pushEnabled: subscriptionCount > 0,
      subscriptionCount,
      vapidPublicKey,
    });
  } catch (err) {
    return apiError(err, 500);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    }
    const body = await request.json().catch(() => ({}));
    const id = typeof body.id === "string" ? body.id : undefined;
    const marked = markNotificationsRead(user.id, id);
    const unreadCount = countUnreadNotifications(user.id);

    if (marked > 0) {
      realtimeHub.broadcastUser(user.id, "notification_read", { unreadCount });
    }

    return NextResponse.json({ marked, unreadCount });
  } catch (err) {
    return apiError(err, 400);
  }
}
