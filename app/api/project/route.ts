import { readStore, resetStore, setHead, touchDraft } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function GET() {
  return json(readStore());
}

export async function POST(request: Request) {
  const body = (await request.json()) as { action?: string; versionId?: string };
  if (body.action === "reset") return json(resetStore());
  if (body.action === "touch") return json({ ok: true, ...touchDraft(), project: readStore().project });
  if (body.action === "setHead" && body.versionId) {
    try {
      const version = setHead(body.versionId);
      return json({ ok: true, version, project: readStore().project });
    } catch (error) {
      const message = error instanceof Error ? error.message : "无法切换头版本";
      return json({ ok: false, failure: { code: "VERSION_MISSING", message, recovery: "刷新后再选。" } }, 404);
    }
  }
  return json({ ok: false, failure: { code: "BAD_ACTION", message: "未知操作。", recovery: "使用 reset、touch 或 setHead。" } }, 400);
}
