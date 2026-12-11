import { NextResponse } from "next/server";
import { apiError, buildGroupPayload } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { realtimeHub } from "@/lib/realtime";
import { createGroup, listGroups } from "@/lib/repository";
import type { GroupMode } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const groups = listGroups();
    return NextResponse.json({ groups });
  } catch (err) {
    return apiError(err, 500);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const currentUser = await getCurrentUser();

    const rawMemberNames = Array.isArray(body.memberNames)
      ? body.memberNames.map(String)
      : [];

    const normalizedMemberNames = rawMemberNames.map((n: string) =>
      currentUser && n.trim() === "我" ? currentUser.displayName : n
    );

    const normalizedMembers = Array.isArray(body.members)
      ? body.members.map(
          (m: {
            name?: string;
            userId?: string | null;
            avatarUrl?: string | null;
            avatarColor?: string;
          }) => {
            const rawName = String(m?.name ?? "").trim();
            if (currentUser && (rawName === "我" || m?.userId === currentUser.id)) {
              return {
                name: rawName === "我" || !rawName ? currentUser.displayName : rawName,
                userId: currentUser.id,
                avatarUrl: currentUser.avatarUrl,
                avatarColor: currentUser.avatarColor,
              };
            }
            return {
              name: rawName,
              userId: m?.userId ?? null,
              avatarUrl: m?.avatarUrl ?? null,
              avatarColor: m?.avatarColor,
            };
          }
        )
      : undefined;

    const created = createGroup({
      name: String(body.name ?? ""),
      mode: (["dining", "travel", "living"].includes(body.mode)
        ? body.mode
        : "dining") as GroupMode,
      baseCurrency: String(body.baseCurrency ?? "TWD"),
      description: String(body.description ?? ""),
      memberNames: normalizedMemberNames,
      members: normalizedMembers,
    });
    realtimeHub.broadcastAllGroups("group_created");
    const payload = buildGroupPayload(created.id);
    return NextResponse.json(payload, { status: 201 });
  } catch (err) {
    return apiError(err, 400);
  }
}
