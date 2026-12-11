import { NextResponse } from "next/server";
import { apiError, buildGroupPayload } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { buildExpensesCsv } from "@/lib/export-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ groupId: string }> };

export async function GET(request: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "請先登入帳號" }, { status: 401 });
    const { groupId } = await context.params;
    const payload = buildGroupPayload(groupId);
    if (!payload) return NextResponse.json({ error: "找不到此群組" }, { status: 404 });

    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format") ?? "csv";
    const safeName = encodeURIComponent(payload.group.name);

    if (format === "json") {
      return new NextResponse(JSON.stringify(payload, null, 2), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename*=UTF-8''${safeName}.json`,
        },
      });
    }

    const csv = buildExpensesCsv(payload.group);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename*=UTF-8''${safeName}.csv`,
      },
    });
  } catch (err) {
    return apiError(err, 500);
  }
}
