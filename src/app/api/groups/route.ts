import { NextResponse } from "next/server";
import { apiError, buildGroupPayload } from "@/lib/api-helpers";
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
    const created = createGroup({
      name: String(body.name ?? ""),
      mode: (["dining", "travel", "living"].includes(body.mode)
        ? body.mode
        : "dining") as GroupMode,
      baseCurrency: String(body.baseCurrency ?? "TWD"),
      description: String(body.description ?? ""),
      memberNames: Array.isArray(body.memberNames)
        ? body.memberNames.map(String)
        : [],
      members: Array.isArray(body.members) ? body.members : undefined,
    });
    realtimeHub.broadcastAllGroups("group_created");
    const payload = buildGroupPayload(created.id);
    return NextResponse.json(payload, { status: 201 });
  } catch (err) {
    return apiError(err, 400);
  }
}
