import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createSessionToken, setSessionCookie, upsertOAuthUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ provider: string }> };

function decodeJwtPayload(jwt: string): Record<string, unknown> {
  const parts = jwt.split(".");
  if (parts.length < 2) throw new Error("Invalid ID token");
  return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
}

export async function GET(request: Request, context: RouteContext) {
  const { provider } = await context.params;
  const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("oauth_state")?.value;
  cookieStore.delete("oauth_state");

  if (provider !== "google" || !code || !state || state !== expectedState) {
    return NextResponse.redirect(`${origin}/?auth_notice=${encodeURIComponent("Google 登入驗證失敗，請重試")}`);
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID || "",
        client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
        redirect_uri: `${origin}/api/auth/oauth/google/callback`,
        grant_type: "authorization_code",
      }),
    });
    const tokens = (await tokenRes.json()) as { id_token?: string };
    if (!tokens.id_token) throw new Error("Missing id_token");

    const claims = decodeJwtPayload(tokens.id_token);
    const user = upsertOAuthUser({
      provider: "google",
      providerSub: String(claims.sub ?? ""),
      email: String(claims.email ?? ""),
      displayName: String(claims.name ?? claims.email ?? "Google 使用者"),
      avatarUrl: claims.picture ? String(claims.picture) : null,
    });
    const session = createSessionToken(user.id);
    await setSessionCookie(session.token, session.expiresAt);
    return NextResponse.redirect(`${origin}/`);
  } catch {
    return NextResponse.redirect(`${origin}/?auth_notice=${encodeURIComponent("Google 登入處理失敗，請稍後再試")}`);
  }
}

/** Apple Sign-In posts code & user info via application/x-www-form-urlencoded (response_mode=form_post) */
export async function POST(request: Request, context: RouteContext) {
  const { provider } = await context.params;
  const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;

  if (provider !== "apple") {
    return NextResponse.json({ error: "Invalid provider" }, { status: 400 });
  }

  try {
    const form = await request.formData();
    const code = String(form.get("code") ?? "");
    const state = String(form.get("state") ?? "");
    const userJson = form.get("user") ? String(form.get("user")) : null;

    const cookieStore = await cookies();
    const expectedState = cookieStore.get("oauth_state")?.value;
    cookieStore.delete("oauth_state");

    if (!code || !state || state !== expectedState) {
      return NextResponse.redirect(`${origin}/?auth_notice=${encodeURIComponent("Apple 登入驗證失敗，請重試")}`);
    }

    const tokenRes = await fetch("https://appleid.apple.com/auth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.APPLE_CLIENT_ID || "",
        client_secret: process.env.APPLE_CLIENT_SECRET || "",
        redirect_uri: `${origin}/api/auth/oauth/apple/callback`,
        grant_type: "authorization_code",
      }),
    });
    const tokens = (await tokenRes.json()) as { id_token?: string };
    if (!tokens.id_token) throw new Error("Missing Apple id_token");

    const claims = decodeJwtPayload(tokens.id_token);
    let displayName = "";
    if (userJson) {
      try {
        const parsed = JSON.parse(userJson);
        displayName = [parsed?.name?.lastName, parsed?.name?.firstName].filter(Boolean).join("");
      } catch {
        // ignore malformed user JSON
      }
    }

    const user = upsertOAuthUser({
      provider: "apple",
      providerSub: String(claims.sub ?? ""),
      email: String(claims.email ?? `${claims.sub}@privaterelay.appleid.com`),
      displayName: displayName || "Apple 使用者",
    });
    const session = createSessionToken(user.id);
    await setSessionCookie(session.token, session.expiresAt);
    return NextResponse.redirect(`${origin}/`);
  } catch {
    return NextResponse.redirect(`${origin}/?auth_notice=${encodeURIComponent("Apple 登入處理失敗，請稍後再試")}`);
  }
}
