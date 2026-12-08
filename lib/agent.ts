import { planInstruction } from "./plans";
import type { ChatMessage, EditOp, Proposal, WorkDefinition } from "./types";
import { applyOps } from "./validate";

const ALLOWED = new Set(["addPage", "addElement", "updateElement", "addAction", "addWorldBook", "updateWorldBook"]);

export function scriptedProposalBody(definition: WorkDefinition, instruction: string): Omit<
  Proposal,
  "id" | "baseVersionId" | "revision" | "createdAt" | "source"
> {
  const plan = planInstruction(definition, instruction);
  return {
    instruction,
    located: plan.located,
    summary: plan.summary,
    ops: plan.ops,
    notes: plan.notes,
    status: plan.status,
    validation: plan.validation,
    failure: plan.failure,
  };
}

export function assessApply(input: {
  status: Proposal["status"];
  proposalRevision: number;
  currentRevision: number;
  definition: WorkDefinition | null;
  ops: EditOp[];
  headLabel: string;
}): { ok: true; definition: WorkDefinition } | { ok: false; failure: { code: string; message: string; recovery: string } } {
  if (input.status !== "pending") {
    return {
      ok: false,
      failure: {
        code: "NOT_PENDING",
        message: "这条提案不能应用。",
        recovery: "校验失败或已经处理过的提案不会写入。请看失败原因，或重新提案。",
      },
    };
  }
  if (input.proposalRevision !== input.currentRevision) {
    return {
      ok: false,
      failure: {
        code: "STALE_DRAFT",
        message: `草稿已发生变化。提案基于修订号 ${input.proposalRevision}，当前是 ${input.currentRevision}。已拒绝写入。`,
        recovery: `放弃这条提案，按现在的作品重新提案。已有可玩版本都还在，头版本仍是「${input.headLabel}」。`,
      },
    };
  }
  if (!input.definition) {
    return {
      ok: false,
      failure: {
        code: "VERSION_MISSING",
        message: "提案指向的版本不在作品里。",
        recovery: "从版本列表另选一个基线再提案。",
      },
    };
  }
  const applied = applyOps(input.definition, input.ops);
  if (!applied.ok) {
    const first = applied.issues[0];
    return { ok: false, failure: { code: first.code, message: first.message, recovery: first.recovery } };
  }
  return { ok: true, definition: applied.definition };
}

export function catalogForModel(definition: WorkDefinition): string {
  const pages = definition.pages
    .map((page) => {
      const elements = page.elements
        .map((element) => `${element.id}:${element.kind}:${element.label}${element.actionId ? `->${element.actionId}` : ""}`)
        .join(", ");
      return `- ${page.id} (${page.kind}) ${page.title} [${elements}]`;
    })
    .join("\n");
  const actions = definition.actions.map((action) => `- ${action.id} ${action.name}`).join("\n") || "（无）";
  const books = definition.worldBook.map((entry) => `- ${entry.id} ${entry.name}`).join("\n") || "（无）";
  return `页面:\n${pages}\n动作:\n${actions}\n世界书:\n${books}`;
}

export function modelProposalMessages(definition: WorkDefinition, instruction: string): ChatMessage[] {
  return [
    {
      role: "system",
      content: [
        "你是互动作品编辑助手。只输出 JSON，不要写解释。",
        "根据作品目录和作者指令，定位修改对象，给出最小操作列表。",
        "允许的 op：addPage、addElement、updateElement、addAction、addWorldBook、updateWorldBook。",
        "不要发明删除全部内容的操作。引用的 actionId、pageId 必须已经存在，或在更早的 op 里被创建。",
        "JSON 形状：{\"summary\":\"\",\"located\":[{\"kind\":\"page|element|action|worldBook|character\",\"id\":\"\",\"label\":\"\",\"reason\":\"\"}],\"notes\":[\"\"],\"ops\":[]}",
        "updateElement.patch 若要把元素移出按钮栏，slot 设为 null。热区必须带 rect {x,y,w,h} 和已有 actionId。",
      ].join("\n"),
    },
    {
      role: "user",
      content: `${catalogForModel(definition)}\n\n作者指令：${instruction}`,
    },
  ];
}

export function parseModelProposal(raw: string, definition: WorkDefinition, instruction: string): ReturnType<typeof scriptedProposalBody> {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) {
    return {
      instruction,
      located: [],
      summary: "模型没有返回可解析的提案。",
      ops: [],
      notes: [raw.slice(0, 500)],
      status: "failed",
      validation: [
        {
          code: "MODEL_PARSE",
          message: "模型输出不是 JSON 提案。",
          recovery: "改用确定性提案，或把指令说得更具体。作品未改动。",
        },
      ],
      failure: {
        code: "MODEL_PARSE",
        message: "模型输出不是 JSON 提案。",
        recovery: "改用确定性提案，或把指令说得更具体。作品未改动。",
      },
    };
  }
  let parsed: { summary?: string; located?: Proposal["located"]; notes?: string[]; ops?: EditOp[] };
  try {
    parsed = JSON.parse(match[0]) as typeof parsed;
  } catch {
    return parseModelProposal("", definition, instruction);
  }
  const ops = (parsed.ops ?? []).filter((op) => op && ALLOWED.has(op.op));
  const rejected = (parsed.ops ?? []).length - ops.length;
  const applied = applyOps(definition, ops);
  const notes = parsed.notes ?? [];
  if (rejected > 0) notes.push(`已丢弃 ${rejected} 个不在允许范围内的操作。`);
  if (!applied.ok) {
    const first = applied.issues[0];
    return {
      instruction,
      located: parsed.located ?? [],
      summary: parsed.summary || "模型提案没有通过校验。",
      ops,
      notes,
      status: "failed",
      validation: applied.issues,
      failure: first,
    };
  }
  if (!ops.length) {
    return {
      instruction,
      located: parsed.located ?? [],
      summary: "模型没有给出可执行的操作。",
      ops: [],
      notes,
      status: "failed",
      validation: [
        {
          code: "EMPTY_OPS",
          message: "提案里没有允许的操作。",
          recovery: "换一条指令，或改用确定性演示提案。",
        },
      ],
      failure: {
        code: "EMPTY_OPS",
        message: "提案里没有允许的操作。",
        recovery: "换一条指令，或改用确定性演示提案。",
      },
    };
  }
  return {
    instruction,
    located: parsed.located ?? [],
    summary: parsed.summary || "模型提出了一组修改。",
    ops,
    notes,
    status: "pending",
    validation: [],
  };
}
