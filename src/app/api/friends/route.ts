import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-helpers";
import { addFriend, deleteFriend, listFriends } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ friends: listFriends() });
  } catch (err) {
    return apiError(err, 500);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const friend = addFriend({
      name: String(body.name ?? ""),
      handle: body.handle ? String(body.handle) : undefined,
    });
    return NextResponse.json({ friend, friends: listFriends() }, { status: 201 });
  } catch (err) {
    return apiError(err, 400);
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id") ?? "";
    if (!id) return NextResponse.json({ error: "缺少好友 ID" }, { status: 400 });
    deleteFriend(id);
    return NextResponse.json({ friends: listFriends() });
  } catch (err) {
    return apiError(err, 400);
  }
}
