import { modelConfig } from "@/lib/llm";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  const project = readStore().project;
  return Response.json(
    {
      ok: true,
      modelConfigured: modelConfig().configured,
      model: modelConfig().model,
      revision: project.revision,
      headVersionId: project.headVersionId,
      versions: project.versions.map((version) => ({
        id: version.id,
        number: version.number,
        label: version.label,
        summary: version.summary,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
