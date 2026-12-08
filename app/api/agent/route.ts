import { applyProposal, createProposal, rejectProposal } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    action?: string;
    instruction?: string;
    baseVersionId?: string;
    source?: "scripted" | "model";
    proposalId?: string;
  };
  try {
    if (body.action === "propose") {
      if (!body.instruction || !body.baseVersionId) {
        return json({ ok: false, failure: { code: "BAD_REQUEST", message: "缺少指令或基线版本。", recovery: "选中一个版本再提案。" } }, 400);
      }
      const proposal = await createProposal({
        instruction: body.instruction,
        baseVersionId: body.baseVersionId,
        source: body.source === "model" ? "model" : "scripted",
      });
      return json({ ok: proposal.status === "pending", proposal });
    }
    if (body.action === "apply" && body.proposalId) {
      const result = applyProposal(body.proposalId);
      return json(result, result.ok ? 200 : 409);
    }
    if (body.action === "reject" && body.proposalId) {
      const proposal = rejectProposal(body.proposalId);
      if (!proposal) return json({ ok: false, failure: { code: "NOT_FOUND", message: "提案不存在。", recovery: "刷新列表。" } }, 404);
      return json({ ok: true, proposal });
    }
    return json({ ok: false, failure: { code: "BAD_ACTION", message: "未知助手操作。", recovery: "使用 propose、apply 或 reject。" } }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : "助手请求失败";
    return json({ ok: false, failure: { code: "AGENT_ERROR", message, recovery: "看运行日志，作品定义应未被破坏。" } }, 500);
  }
}
