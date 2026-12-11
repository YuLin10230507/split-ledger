import { NextResponse } from "next/server";
import { apiError, buildGroupPayload } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { realtimeHub } from "@/lib/realtime";
import { createGroup, listGroupsForUser } from "@/lib/repository";
import type { GroupMode } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    }
    const groups = listGroupsForUser(user);
    return NextResponse.json({ groups });
  } catch (err) {
    return apiError(err, 500);
  }
}

export async function POST(request: Request) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    }
    const body = await request.json();

    const creatorMember = {
      name: currentUser.displayName,
      userId: currentUser.id,
      avatarUrl: currentUser.avatarUrl,
      avatarColor: currentUser.avatarColor,
    };

    const extraMembers = Array.isArray(body.members)
      ? body.members
          .map(
            (m: {
              name?: string;
              userId?: string | null;
              avatarUrl?: string | null;
              avatarColor?: string;
            }) => ({
              name: String(m?.name ?? "").trim(),
              userId: m?.userId ?? null,
              avatarUrl: m?.avatarUrl ?? null,
              avatarColor: m?.avatarColor,
            })
          )
          .filter(
            (m: { name: string; userId: string | null }) =>
              m.name.length > 0 && m.userId !== currentUser.id && m.name !== "我"
          )
      : [];

    const normalizedMembers = [creatorMember, ...extraMembers];

    const created = createGroup({
      name: String(body.name ?? ""),
      mode: (["dining", "travel", "living"].includes(body.mode)
        ? body.mode
        : "dining") as GroupMode,
      baseCurrency: String(body.baseCurrency ?? "TWD"),
      description: String(body.description ?? ""),
      memberNames: normalizedMembers.map((m) => m.name),
      members: normalizedMembers,
    });
    realtimeHub.broadcastAllGroups("group_created");
    const payload = buildGroupPayload(created.id);
    return NextResponse.json(payload, { status: 201 });
  } catch (err) {
    return apiError(err, 400);
  }
}
