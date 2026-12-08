import fs from "fs";
import path from "path";
import { assessApply, parseModelProposal, scriptedProposalBody } from "./agent";
import { chatComplete, modelConfig } from "./llm";
import { freshState, navigate, performAction, speak } from "./runtime";
import { seedStore } from "./seed";
import type { PlaySession, Proposal, StoreData, WorkDefinition, WorkVersion } from "./types";
import { assertDefinition } from "./validate";

const FILE = path.join(process.cwd(), "data", "runtime.json");

let cache: StoreData | null = null;

function persist(data: StoreData) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
  cache = data;
}

export function readStore(): StoreData {
  if (cache) return cache;
  if (fs.existsSync(FILE)) {
    cache = JSON.parse(fs.readFileSync(FILE, "utf8")) as StoreData;
    return cache;
  }
  const seeded = seedStore();
  persist(seeded);
  return seeded;
}

export function resetStore(): StoreData {
  const seeded = seedStore();
  persist(seeded);
  return seeded;
}

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function labelFromInstruction(instruction: string, number: number): string {
  if (/热区/.test(instruction)) return "局部调整";
  if (/演练|直播作息/.test(instruction)) return "演练条目";
  if (/世界书/.test(instruction)) return "世界书修改";
  if (/客厅/.test(instruction)) return "界面修改";
  if (/open_fridge|不存在的动作/.test(instruction)) return "未应用";
  return `版本 ${number}`;
}

export function getVersion(data: StoreData, versionId: string): WorkVersion | undefined {
  return data.project.versions.find((version) => version.id === versionId);
}

export function headVersion(data: StoreData): WorkVersion {
  const found = getVersion(data, data.project.headVersionId);
  if (!found) throw new Error("头版本丢失");
  return found;
}

export async function createProposal(input: {
  instruction: string;
  baseVersionId: string;
  source: "scripted" | "model";
}): Promise<Proposal> {
  const data = readStore();
  const base = getVersion(data, input.baseVersionId);
  if (!base) throw Object.assign(new Error("找不到基线版本。"), { status: 404 });
  let body: ReturnType<typeof scriptedProposalBody>;
  if (input.source === "model") {
    if (!modelConfig().configured) {
      body = {
        instruction: input.instruction,
        located: [],
        summary: "没有配置模型。",
        ops: [],
        notes: [],
        status: "failed",
        validation: [
          {
            code: "NO_MODEL",
            message: "未设置 OPENAI_API_KEY，不能走真实模型提案。",
            recovery: "改用确定性提案。演示指令不需要钥匙。作品未改动。",
          },
        ],
        failure: {
          code: "NO_MODEL",
          message: "未设置 OPENAI_API_KEY，不能走真实模型提案。",
          recovery: "改用确定性提案。演示指令不需要钥匙。作品未改动。",
        },
      };
    } else {
      try {
        const { modelProposalMessages } = await import("./agent");
        const result = await chatComplete(modelProposalMessages(base.definition, input.instruction), 0.2);
        body = parseModelProposal(result.text, base.definition, input.instruction);
      } catch (error) {
        const message = error instanceof Error ? error.message : "模型提案失败";
        body = {
          instruction: input.instruction,
          located: [],
          summary: "真实模型提案失败。",
          ops: [],
          notes: [],
          status: "failed",
          validation: [{ code: "MODEL_ERROR", message, recovery: "改用确定性提案。作品未改动。" }],
          failure: { code: "MODEL_ERROR", message, recovery: "改用确定性提案。作品未改动。" },
        };
      }
    }
  } else {
    body = scriptedProposalBody(base.definition, input.instruction);
  }
  const proposal: Proposal = {
    ...body,
    id: uid("proposal"),
    baseVersionId: base.id,
    revision: data.project.revision,
    createdAt: new Date().toISOString(),
    source: input.source,
  };
  data.project.proposals.unshift(proposal);
  data.project.proposals = data.project.proposals.slice(0, 40);
  persist(data);
  return proposal;
}

export function applyProposal(proposalId: string):
  | { ok: true; version: WorkVersion; proposal: Proposal }
  | { ok: false; proposal?: Proposal; failure: { code: string; message: string; recovery: string } } {
  const data = readStore();
  const proposal = data.project.proposals.find((item) => item.id === proposalId);
  if (!proposal) {
    return {
      ok: false,
      failure: { code: "NOT_FOUND", message: "提案不存在。", recovery: "重新生成一条提案。" },
    };
  }
  const base = getVersion(data, proposal.baseVersionId);
  const head = headVersion(data);
  const assessed = assessApply({
    status: proposal.status,
    proposalRevision: proposal.revision,
    currentRevision: data.project.revision,
    definition: base?.definition ?? null,
    ops: proposal.ops,
    headLabel: `${head.label} v${head.number}`,
  });
  if (!assessed.ok) {
    proposal.status = "failed";
    proposal.failure = assessed.failure;
    proposal.validation = proposal.validation.length ? proposal.validation : [assessed.failure];
    persist(data);
    return { ok: false, proposal, failure: assessed.failure };
  }
  const number = Math.max(...data.project.versions.map((version) => version.number)) + 1;
  const version: WorkVersion = {
    id: uid("ver"),
    number,
    label: labelFromInstruction(proposal.instruction, number),
    summary: proposal.summary,
    parentId: proposal.baseVersionId,
    createdAt: new Date().toISOString(),
    definition: assessed.definition,
    origin: {
      instruction: proposal.instruction,
      located: proposal.located,
      summary: proposal.summary,
      source: proposal.source,
    },
  };
  data.project.versions.push(version);
  data.project.headVersionId = version.id;
  data.project.revision += 1;
  proposal.status = "applied";
  proposal.resultVersionId = version.id;
  persist(data);
  return { ok: true, version, proposal };
}

export function rejectProposal(proposalId: string): Proposal | null {
  const data = readStore();
  const proposal = data.project.proposals.find((item) => item.id === proposalId);
  if (!proposal) return null;
  if (proposal.status === "pending") proposal.status = "rejected";
  persist(data);
  return proposal;
}

export function touchDraft(): { revision: number } {
  const data = readStore();
  data.project.revision += 1;
  persist(data);
  return { revision: data.project.revision };
}

export function setHead(versionId: string): WorkVersion {
  const data = readStore();
  const version = getVersion(data, versionId);
  if (!version) throw Object.assign(new Error("版本不存在。"), { status: 404 });
  data.project.headVersionId = version.id;
  data.project.revision += 1;
  persist(data);
  return version;
}

export function saveDefinition(input: {
  baseVersionId: string;
  revision: number;
  definition: WorkDefinition;
  label: string;
  summary: string;
}): { ok: true; version: WorkVersion } | { ok: false; failure: { code: string; message: string; recovery: string } } {
  const data = readStore();
  const head = headVersion(data);
  if (input.revision !== data.project.revision) {
    return {
      ok: false,
      failure: {
        code: "STALE_DRAFT",
        message: "保存时草稿修订号已经变了。",
        recovery: `没有写入。头版本仍是「${head.label}」。重新打开这一版再改。`,
      },
    };
  }
  if (!getVersion(data, input.baseVersionId)) {
    return {
      ok: false,
      failure: { code: "VERSION_MISSING", message: "基线版本不存在。", recovery: "从版本列表重新选择。" },
    };
  }
  const issues = assertDefinition(input.definition);
  if (issues.length) {
    return { ok: false, failure: { code: issues[0].code, message: issues[0].message, recovery: issues[0].recovery } };
  }
  const number = Math.max(...data.project.versions.map((version) => version.number)) + 1;
  const version: WorkVersion = {
    id: uid("ver"),
    number,
    label: input.label || `手动修订 v${number}`,
    summary: input.summary || "创作者在编辑器里保存的一版。",
    parentId: input.baseVersionId,
    createdAt: new Date().toISOString(),
    definition: input.definition,
    origin: {
      instruction: "（编辑器手动保存）",
      located: [],
      summary: input.summary || "手动保存",
      source: "manual",
    },
  };
  data.project.versions.push(version);
  data.project.headVersionId = version.id;
  data.project.revision += 1;
  persist(data);
  return { ok: true, version };
}

export function startSession(versionId: string): PlaySession {
  const data = readStore();
  const version = getVersion(data, versionId) ?? headVersion(data);
  const session: PlaySession = {
    id: uid("session"),
    versionId: version.id,
    versionLabel: version.label,
    versionNumber: version.number,
    turns: [],
    createdAt: new Date().toISOString(),
    ...freshState(version.definition),
  };
  data.sessions.unshift(session);
  data.sessions = data.sessions.slice(0, 30);
  persist(data);
  return session;
}

export function getSession(sessionId: string): PlaySession | undefined {
  return readStore().sessions.find((session) => session.id === sessionId);
}

function replaceSession(session: PlaySession) {
  const data = readStore();
  const index = data.sessions.findIndex((item) => item.id === session.id);
  if (index < 0) throw new Error("会话不存在");
  data.sessions[index] = session;
  persist(data);
}

export function sessionAction(sessionId: string, actionId: string) {
  const data = readStore();
  const session = data.sessions.find((item) => item.id === sessionId);
  const version = session && getVersion(data, session.versionId);
  if (!session || !version) return { error: "会话或版本不存在。" };
  const result = performAction(version.definition, session, actionId);
  if (result.error) return { error: result.error, session };
  const next = { ...session, ...result.state };
  replaceSession(next);
  return { session: next, notice: result.notice };
}

export function sessionNavigate(sessionId: string, pageId: string) {
  const data = readStore();
  const session = data.sessions.find((item) => item.id === sessionId);
  const version = session && getVersion(data, session.versionId);
  if (!session || !version) return { error: "会话或版本不存在。" };
  const result = navigate(version.definition, session, pageId);
  if (result.error) return { error: result.error, session };
  const next = { ...session, ...result.state };
  replaceSession(next);
  return { session: next };
}

export async function sessionTurn(sessionId: string, text: string) {
  const data = readStore();
  const session = data.sessions.find((item) => item.id === sessionId);
  const version = session && getVersion(data, session.versionId);
  if (!session || !version) return { error: "会话或版本不存在。" };
  if (!text.trim()) return { error: "不能发送空消息。", session };
  const page = version.definition.pages.find((item) => item.id === session.currentPageId);
  if (!page || page.kind !== "dm") return { error: "现在不在私信页，先回去再对话。", session };
  const complete = modelConfig().configured ? chatComplete : undefined;
  const result = await speak(version.definition, session, text, complete);
  replaceSession(result.session);
  return { session: result.session, turn: result.turn };
}
