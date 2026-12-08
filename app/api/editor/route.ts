import { saveDefinition } from "@/lib/store";
import type { WorkDefinition } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json()) as {
    baseVersionId?: string;
    revision?: number;
    definition?: WorkDefinition;
    label?: string;
    summary?: string;
  };
  if (!body.baseVersionId || typeof body.revision !== "number" || !body.definition) {
    return Response.json(
      { ok: false, failure: { code: "BAD_REQUEST", message: "保存缺少版本、修订号或作品定义。", recovery: "重新打开编辑器。" } },
      { status: 400 },
    );
  }
  const result = saveDefinition({
    baseVersionId: body.baseVersionId,
    revision: body.revision,
    definition: body.definition,
    label: body.label || "手动修订",
    summary: body.summary || "创作者在面板里改了页面或世界书。",
  });
  return Response.json(result, { status: result.ok ? 200 : 409, headers: { "Cache-Control": "no-store" } });
}
