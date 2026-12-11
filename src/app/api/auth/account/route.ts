import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-helpers";
import { clearSessionCookie, deleteUserAccount, getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Permanently deletes the signed-in user's account.
 * Mandatory per Apple App Store Review Guideline 5.1.1(v).
 */
export async function DELETE() {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    }
    deleteUserAccount(current.id);
    await clearSessionCookie();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err, 400);
  }
}
