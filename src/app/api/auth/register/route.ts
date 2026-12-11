import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-helpers";
import { createSessionToken, registerWithEmail, setSessionCookie } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const user = registerWithEmail({
      email: String(body.email ?? ""),
      password: String(body.password ?? ""),
      displayName: String(body.displayName ?? ""),
      handle: body.handle ? String(body.handle) : undefined,
    });
    const session = createSessionToken(user.id);
    await setSessionCookie(session.token, session.expiresAt);
    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    return apiError(err, 400);
  }
}
