import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import {
  countUserPushSubscriptions,
  removePushSubscription,
  savePushSubscription,
} from "@/lib/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    }
    const body = await request.json();
    const userAgent = request.headers.get("user-agent") ?? "";
    const saved = savePushSubscription(
      user.id,
      {
        endpoint: String(body.endpoint ?? ""),
        keys: {
          p256dh: String(body.keys?.p256dh ?? ""),
          auth: String(body.keys?.auth ?? ""),
        },
      },
      userAgent
    );
    const subscriptionCount = countUserPushSubscriptions(user.id);
    return NextResponse.json({
      ok: true,
      id: saved.id,
      pushEnabled: subscriptionCount > 0,
      subscriptionCount,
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
    const body = await request.json().catch(() => ({}));
    const endpoint = typeof body.endpoint === "string" ? body.endpoint : null;
    removePushSubscription(user.id, endpoint);
    const subscriptionCount = countUserPushSubscriptions(user.id);
    return NextResponse.json({
      ok: true,
      pushEnabled: subscriptionCount > 0,
      subscriptionCount,
    });
  } catch (err) {
    return apiError(err, 400);
  }
}
