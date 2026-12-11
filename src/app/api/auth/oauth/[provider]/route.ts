import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createSessionToken, setSessionCookie, upsertOAuthUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ provider: string }> };

export async function GET(request: Request, context: RouteContext) {
  const { provider } = await context.params;
  if (provider !== "google" && provider !== "apple") {
    return NextResponse.json({ error: "不支援的登入方式" }, { status: 400 });
  }

  const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  const redirectUri = `${origin}/api/auth/oauth/${provider}/callback`;
  const state = crypto.randomBytes(16).toString("hex");

  const cookieStore = await cookies();
  cookieStore.set("oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 600,
    path: "/",
  });

  if (provider === "google" && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("state", state);
    return NextResponse.redirect(url.toString());
  }

  if (provider === "apple" && process.env.APPLE_CLIENT_ID) {
    const url = new URL("https://appleid.apple.com/auth/authorize");
    url.searchParams.set("client_id", process.env.APPLE_CLIENT_ID);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("response_mode", "form_post");
    url.searchParams.set("scope", "name email");
    url.searchParams.set("state", state);
    return NextResponse.redirect(url.toString());
  }

  // Local development convenience mode when OAuth secrets are not configured yet
  if (process.env.ALLOW_DEMO_OAUTH === "true") {
    const user = upsertOAuthUser({
      provider,
      providerSub: `demo_${provider}_user`,
      email: provider === "google" ? "demo.google@splitledger.app" : "demo.apple@privaterelay.appleid.com",
      displayName: provider === "google" ? "Google 測試用戶" : "Apple 測試用戶",
    });
    const session = createSessionToken(user.id);
    await setSessionCookie(session.token, session.expiresAt);
    return NextResponse.redirect(`${origin}/`);
  }

  const label = provider === "google" ? "Google" : "Apple";
  return NextResponse.redirect(
    `${origin}/?auth_notice=${encodeURIComponent(`尚未設定 ${label} OAuth 金鑰，請先於環境變數配置或使用 Email 註冊登入`)}`
  );
}
