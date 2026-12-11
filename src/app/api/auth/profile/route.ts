import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-helpers";
import { getCurrentUser, updateUserProfile } from "@/lib/auth";
import { realtimeHub } from "@/lib/realtime";
import { getFriendUserIds } from "@/lib/social";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    }
    const body = await request.json();
    const user = updateUserProfile(current.id, {
      displayName: body.displayName,
      handle: body.handle,
      avatarUrl: body.avatarUrl,
      avatarColor: body.avatarColor,
      paymentNote: body.paymentNote,
      defaultCurrency: body.defaultCurrency,
      themeHex: body.themeHex,
    });
    for (const friendId of getFriendUserIds(current.id)) {
      realtimeHub.broadcastUser(friendId, "friend_updated");
    }
    return NextResponse.json({ user });
  } catch (err) {
    return apiError(err, 400);
  }
}
