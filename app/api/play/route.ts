import { getSession, sessionAction, sessionNavigate, sessionTurn, startSession } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    action?: string;
    versionId?: string;
    sessionId?: string;
    actionId?: string;
    pageId?: string;
    text?: string;
  };
  if (body.action === "start" && body.versionId) {
    return json({ ok: true, session: startSession(body.versionId) });
  }
  if (!body.sessionId) {
    return json({ ok: false, error: "缺少会话。" }, 400);
  }
  if (body.action === "get") {
    const session = getSession(body.sessionId);
    if (!session) return json({ ok: false, error: "会话不存在，重新试玩即可。" }, 404);
    return json({ ok: true, session });
  }
  if (body.action === "act" && body.actionId) return json({ ok: true, ...sessionAction(body.sessionId, body.actionId) });
  if (body.action === "go" && body.pageId) return json({ ok: true, ...sessionNavigate(body.sessionId, body.pageId) });
  if (body.action === "say") return json({ ok: true, ...(await sessionTurn(body.sessionId, body.text ?? "")) });
  return json({ ok: false, error: "未知试玩操作。" }, 400);
}
