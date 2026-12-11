import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-helpers";
import { createSessionToken, loginWithEmail, setSessionCookie } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const user = loginWithEmail({
      email: String(body.email ?? ""),
      password: String(body.password ?? ""),
    });
    const session = createSessionToken(user.id);
    await setSessionCookie(session.token, session.expiresAt);
    return NextResponse.json({ user });
  } catch (err) {
    return apiError(err, 401);
  }
}
