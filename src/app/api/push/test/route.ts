import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { sendTestPushToUser } from "@/lib/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    }
    const result = await sendTestPushToUser(user.id);
    if (result.subscriptionCount === 0) {
      return NextResponse.json(
        { error: "尚未啟用系統推播，請先點「開啟系統推播」" },
        { status: 400 }
      );
    }
    return NextResponse.json(result);
  } catch (err) {
    return apiError(err, 500);
  }
}
