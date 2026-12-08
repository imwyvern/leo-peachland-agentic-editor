"use client";

import { useEffect, useMemo, useState } from "react";
import { Phone, Stage } from "@/components/stage/Stage";
import { describeOp } from "@/lib/describe";
import { PRESETS } from "@/lib/presets";
import { freshState, navigate, performAction } from "@/lib/runtime";
import type { ElementPatch, PageElement, PlayState, Project, Proposal, WorkDefinition, WorldBookEntry } from "@/lib/types";

const PRESET_BUTTONS: { label: string; text: string }[] = [
  { label: "1. 加客厅和私信入口", text: PRESETS.livingRoom },
  { label: "2. 夜宵改到桌面热区", text: PRESETS.hotzone },
  { label: "3. 加世界书条件", text: PRESETS.worldBook },
  { label: "失败：绑定不存在的动作", text: PRESETS.missingAction },
  { label: "演练：一条能通过校验的提案", text: PRESETS.probe },
];

export default function EditorApp() {
  const [project, setProject] = useState<Project | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [draft, setDraft] = useState<WorkDefinition | null>(null);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<"pages" | "people" | "book" | "actions">("pages");
  const [pageId, setPageId] = useState("dm");
  const [elementId, setElementId] = useState<string | null>(null);
  const [bookId, setBookId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PlayState | null>(null);
  const [instruction, setInstruction] = useState<string>(PRESETS.hotzone);
  const [source, setSource] = useState<"scripted" | "model">("scripted");
  const [modelOn, setModelOn] = useState(false);
  const [banner, setBanner] = useState("");
  const [bannerOk, setBannerOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function loadProject(): Promise<Project> {
    const data = (await fetch("/api/project").then((response) => response.json())) as { project: Project };
    setProject(data.project);
    return data.project;
  }

  function adopt(nextProject: Project, versionId: string) {
    const version = nextProject.versions.find((item) => item.id === versionId) ?? nextProject.versions.at(-1);
    if (!version) return;
    setSelectedId(version.id);
    setDraft(structuredClone(version.definition));
    setDirty(false);
    const state = freshState(version.definition);
    setPreview(state);
    setPageId(version.definition.pages.some((page) => page.id === "living-room") ? "living-room" : state.currentPageId);
    setBookId(version.definition.worldBook[0]?.id ?? null);
    setElementId(version.definition.pages.flatMap((page) => page.elements).find((element) => element.id === "btn-snack")?.id ?? null);
    const snack = version.definition.pages.flatMap((page) => page.elements).find((element) => element.id === "btn-snack");
    const hasBook = version.definition.worldBook.some((entry) => entry.id === "wb-snack-ritual");
    if (!version.definition.pages.some((page) => page.id === "living-room")) setInstruction(PRESETS.livingRoom);
    else if (snack?.kind === "button") setInstruction(PRESETS.hotzone);
    else if (!hasBook) setInstruction(PRESETS.worldBook);
    else setInstruction(PRESETS.missingAction);
  }

  useEffect(() => {
    loadProject().then((next) => adopt(next, next.headVersionId));
    fetch("/api/health")
      .then((response) => response.json())
      .then((data: { modelConfigured?: boolean }) => setModelOn(Boolean(data.modelConfigured)))
      .catch(() => setModelOn(false));
  }, []);

  const selected = project?.versions.find((version) => version.id === selectedId);
  const stageState = useMemo(() => (preview ? { ...preview, currentPageId: pageId } : null), [preview, pageId]);
  const page = draft?.pages.find((item) => item.id === pageId);
  const element = page?.elements.find((item) => item.id === elementId);
  const book = draft?.worldBook.find((item) => item.id === bookId);

  function mutate(recipe: (definition: WorkDefinition) => void) {
    setDraft((current) => {
      if (!current) return current;
      const next = structuredClone(current);
      recipe(next);
      return next;
    });
    setDirty(true);
  }

  function chooseVersion(versionId: string) {
    if (!project) return;
    if (dirty && !window.confirm("当前修改还没保存。换版本会丢掉它们。")) return;
    adopt(project, versionId);
    setBanner("");
  }

  async function saveDraft() {
    if (!draft || !project) return;
    setBusy(true);
    setBanner("");
    try {
      const result = await post("/api/editor", {
        baseVersionId: selectedId,
        revision: project.revision,
        definition: draft,
        label: "手动修订",
        summary: "创作者在页面或世界书面板里继续编辑。",
      });
      if (!result.ok || !result.version) {
        setBannerOk(false);
        setBanner(result.failure ? `${result.failure.message} ${result.failure.recovery}` : "保存被拒绝。");
        return;
      }
      const next = await loadProject();
      adopt(next, result.version.id);
      setBannerOk(true);
      setBanner(`已保存为 v${result.version.number}。之前的版本还在列表里。`);
    } finally {
      setBusy(false);
    }
  }

  async function propose() {
    setBusy(true);
    setBanner("");
    try {
      const result = await post("/api/agent", {
        action: "propose",
        instruction,
        baseVersionId: selectedId,
        source,
      });
      await loadProject();
      setBannerOk(result.ok);
      setBanner(result.ok ? "提案已经生成。看完定位和操作后再决定是否应用。" : result.proposal?.failure?.message || "提案没有通过。");
    } finally {
      setBusy(false);
    }
  }

  async function apply(proposalId: string) {
    setBusy(true);
    try {
      const result = await post("/api/agent", { action: "apply", proposalId });
      const next = await loadProject();
      if (!result.ok || !result.version) {
        setBannerOk(false);
        setBanner(result.failure ? `${result.failure.message} ${result.failure.recovery}` : "没有写入。");
        return;
      }
      adopt(next, result.version.id);
      setBannerOk(true);
      setBanner(`已写入 v${result.version.number}。上一版仍然可以试玩。`);
    } finally {
      setBusy(false);
    }
  }

  async function reject(proposalId: string) {
    await post("/api/agent", { action: "reject", proposalId });
    await loadProject();
  }

  async function touch() {
    await post("/api/project", { action: "touch" });
    await loadProject();
    setBannerOk(false);
    setBanner("修订号已经加一，作品定义没变。现在去应用一条旧提案，会得到「草稿已发生变化」。");
  }

  async function reset() {
    if (!window.confirm("恢复仓库里交付的四个版本？本机后来保存的版本会被清掉。")) return;
    await post("/api/project", { action: "reset" });
    const next = await loadProject();
    adopt(next, next.headVersionId);
    setBannerOk(true);
    setBanner("已回到交付状态：头版本是最终版。");
  }

  async function makeHead() {
    await post("/api/project", { action: "setHead", versionId: selectedId });
    await loadProject();
    setBannerOk(true);
    setBanner("头版本已切回来。这只改指针，不删除其他版本。");
  }

  function onNavigate(target: string) {
    if (!draft || !stageState) return;
    const result = navigate(draft, stageState, target);
    if (result.error) {
      setNotice(result.error);
      return;
    }
    setPreview(result.state);
    setPageId(target);
    setNotice("");
  }

  function onAction(actionId: string) {
    if (!draft || !stageState) return;
    const result = performAction(draft, stageState, actionId);
    setNotice(result.notice || result.error || "");
    if (!result.error) setPreview(result.state);
  }

  if (!project || !draft || !selected || !stageState) return <p className="boot">正在打开作品…</p>;

  return (
    <main className="editor-shell">
      <aside className="editor-side">
        <p className="eyebrow">
          <a href="/">夜谈</a>
        </p>
        <h1>作品编辑器</h1>
        <p className="muted">头版本 v{project.versions.find((version) => version.id === project.headVersionId)?.number} · 修订号 {project.revision}</p>
        <div className="version-list">
          {project.versions.map((version) => (
            <button key={version.id} className={version.id === selectedId ? "active" : ""} type="button" onClick={() => chooseVersion(version.id)}>
              <strong>
                v{version.number} {version.label}
                {version.id === project.headVersionId ? " · 头" : ""}
              </strong>
              <br />
              <small>{version.summary}</small>
            </button>
          ))}
        </div>
        <div className="home-actions">
          <a className="btn btn-tiny btn-primary" href={`/play?v=${selectedId}`}>
            试玩此版本
          </a>
          <button className="btn btn-tiny btn-ghost" type="button" onClick={makeHead}>
            设为头版本
          </button>
          <button className="btn btn-tiny btn-ghost" type="button" onClick={reset}>
            恢复交付版本
          </button>
        </div>
        {selected.origin ? (
          <p className="muted">
            这一版来自指令：{selected.origin.instruction}
          </p>
        ) : (
          <p className="muted">初始版是开场种子，没有助手提案。</p>
        )}
      </aside>
      <section className="editor-main">
        <div className="tabs">
          {(
            [
              ["pages", "页面"],
              ["people", "角色与设定"],
              ["book", "世界书"],
              ["actions", "动作"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} className={tab === id ? "active" : ""} type="button" onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
          <button className="btn btn-tiny btn-primary" type="button" disabled={!dirty || busy} onClick={saveDraft}>
            {dirty ? "保存为新版本" : "没有未保存修改"}
          </button>
        </div>
        {banner ? <div className={`banner ${bannerOk ? "ok" : ""}`}>{banner}</div> : null}
        <div className="editor-stage">
          <Phone caption={`${page?.title ?? ""} · 手机宽度`}>
            <Stage
              definition={draft}
              state={stageState}
              mode="preview"
              notice={notice}
              selectedElementId={elementId}
              onNavigate={onNavigate}
              onAction={onAction}
              onSelectElement={(id) => {
                setElementId(id);
                setTab("pages");
              }}
            />
          </Phone>
          <div>
            {tab === "pages" ? (
              <PageEditor
                draft={draft}
                pageId={pageId}
                element={element}
                onPage={(id) => {
                  setPageId(id);
                  setElementId(null);
                }}
                onElement={mutate}
              />
            ) : null}
            {tab === "people" ? <PeopleEditor draft={draft} onChange={mutate} /> : null}
            {tab === "book" ? <BookEditor draft={draft} book={book} bookId={bookId} onPick={setBookId} onChange={mutate} /> : null}
            {tab === "actions" ? <ActionList draft={draft} /> : null}
          </div>
        </div>
      </section>
      <aside className="assistant">
        <p className="eyebrow">AI 助手</p>
        <h2>只提案，不直接改作品</h2>
        <p className="muted">
          基线是 v{selected.number} {selected.label}。助手先定位，再列出操作。你点应用之后才会生成新版本。
          {modelOn ? " 已检测到模型钥匙。" : " 当前没有模型钥匙，演示指令走确定性提案器。"}
        </p>
        <div className="tabs">
          <button className={source === "scripted" ? "active" : ""} type="button" onClick={() => setSource("scripted")}>
            确定性
          </button>
          <button className={source === "model" ? "active" : ""} type="button" onClick={() => setSource("model")}>
            真实模型
          </button>
        </div>
        <div className="preset-list">
          {PRESET_BUTTONS.map((preset) => (
            <button key={preset.label} className="preset" type="button" onClick={() => setInstruction(preset.text)}>
              {preset.label}
            </button>
          ))}
        </div>
        <label className="field">
          <span>指令</span>
          <textarea value={instruction} onChange={(event) => setInstruction(event.target.value)} />
        </label>
        <div className="home-actions">
          <button className="btn btn-primary" type="button" disabled={busy} onClick={propose}>
            提出修改
          </button>
          <button className="btn btn-danger" type="button" disabled={busy} onClick={touch}>
            模拟草稿变化
          </button>
        </div>
        {project.proposals.map((proposal) => (
          <ProposalCard
            key={proposal.id}
            proposal={proposal}
            revision={project.revision}
            busy={busy}
            onApply={() => apply(proposal.id)}
            onReject={() => reject(proposal.id)}
          />
        ))}
      </aside>
    </main>
  );
}

function PageEditor({
  draft,
  pageId,
  element,
  onPage,
  onElement,
}: {
  draft: WorkDefinition;
  pageId: string;
  element?: PageElement;
  onPage: (id: string) => void;
  onElement: (recipe: (definition: WorkDefinition) => void) => void;
}) {
  return (
    <div className="form-grid">
      <div className="page-list">
        {draft.pages.map((page) => (
          <button key={page.id} className={page.id === pageId ? "active" : ""} type="button" onClick={() => onPage(page.id)}>
            <strong>{page.title}</strong>
            <br />
            <small>
              {page.kind === "dm" ? "私信" : "场景"} · {page.elements.length} 个元素
            </small>
          </button>
        ))}
      </div>
      {element ? (
        <ElementForm
          element={element}
          actions={draft.actions.map((action) => action.id)}
          pages={draft.pages.map((page) => page.id)}
          onChange={(patch) =>
            onElement((definition) => {
              const found = definition.pages.find((page) => page.id === pageId)?.elements.find((item) => item.id === element.id);
              if (!found) return;
              Object.assign(found, patch);
              if (patch.slot === null) delete found.slot;
              if ("actionId" in patch && !patch.actionId) delete found.actionId;
              if ("targetPageId" in patch && !patch.targetPageId) delete found.targetPageId;
            })
          }
        />
      ) : (
        <p className="muted">点左侧手机里的元素，或从上面的页面继续看。元素上的动作 id 决定试玩时会发生什么。</p>
      )}
    </div>
  );
}

function ElementForm({
  element,
  actions,
  pages,
  onChange,
}: {
  element: PageElement;
  actions: string[];
  pages: string[];
  onChange: (patch: ElementPatch) => void;
}) {
  return (
    <div className="form-grid">
      <p className="kicker">元素 {element.id}</p>
      <label className="field">
        <span>标签</span>
        <input value={element.label} onChange={(event) => onChange({ label: event.target.value })} />
      </label>
      <label className="field">
        <span>提示</span>
        <input value={element.hint ?? ""} onChange={(event) => onChange({ hint: event.target.value })} />
      </label>
      <div className="row-2">
        <label className="field">
          <span>类型</span>
          <select
            value={element.kind}
            onChange={(event) => {
              const kind = event.target.value as PageElement["kind"];
              const needsRect = kind === "hotzone" || kind === "prop";
              onChange({
                kind,
                rect: needsRect ? element.rect ?? { x: 58, y: 58, w: 30, h: 16 } : element.rect,
              });
            }}
          >
            <option value="button">按钮</option>
            <option value="hotzone">热区</option>
            <option value="nav">跳转</option>
            <option value="prop">布景</option>
            <option value="text">文字</option>
          </select>
        </label>
        <label className="field">
          <span>栏位</span>
          <select
            value={element.slot ?? ""}
            onChange={(event) => onChange({ slot: event.target.value ? (event.target.value as PageElement["slot"]) : null })}
          >
            <option value="">画布坐标</option>
            <option value="header">页头</option>
            <option value="dock">底部按钮</option>
          </select>
        </label>
      </div>
      <label className="field">
        <span>动作 id（必须已存在，除非你先新增动作）</span>
        <input list="action-ids" value={element.actionId ?? ""} onChange={(event) => onChange({ actionId: event.target.value })} />
        <datalist id="action-ids">
          {actions.map((id) => (
            <option key={id} value={id} />
          ))}
        </datalist>
      </label>
      <label className="field">
        <span>跳转目标</span>
        <select value={element.targetPageId ?? ""} onChange={(event) => onChange({ targetPageId: event.target.value })}>
          <option value="">无</option>
          {pages.map((id) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </select>
      </label>
      {element.rect || element.kind === "hotzone" || element.kind === "prop" ? (
        <div className="row-2">
          {(["x", "y", "w", "h"] as const).map((key) => (
            <label key={key} className="field">
              <span>{key}</span>
              <input
                type="number"
                value={element.rect?.[key] ?? 0}
                onChange={(event) =>
                  onChange({
                    rect: {
                      x: element.rect?.x ?? 0,
                      y: element.rect?.y ?? 0,
                      w: element.rect?.w ?? 20,
                      h: element.rect?.h ?? 12,
                      [key]: Number(event.target.value),
                    },
                  })
                }
              />
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function PeopleEditor({ draft, onChange }: { draft: WorkDefinition; onChange: (recipe: (definition: WorkDefinition) => void) => void }) {
  const character = draft.characters[0];
  if (!character) return null;
  return (
    <div className="form-grid">
      <label className="field">
        <span>人设</span>
        <textarea
          value={character.persona}
          onChange={(event) =>
            onChange((definition) => {
              definition.characters[0].persona = event.target.value;
            })
          }
        />
      </label>
      <label className="field">
        <span>说话方式</span>
        <textarea
          value={character.speechStyle}
          onChange={(event) =>
            onChange((definition) => {
              definition.characters[0].speechStyle = event.target.value;
            })
          }
        />
      </label>
      <label className="field">
        <span>世界设定（每轮都在上下文里，不受世界书条件控制）</span>
        <textarea
          value={draft.setting.summary}
          onChange={(event) =>
            onChange((definition) => {
              definition.setting.summary = event.target.value;
            })
          }
        />
      </label>
    </div>
  );
}

function BookEditor({
  draft,
  book,
  bookId,
  onPick,
  onChange,
}: {
  draft: WorkDefinition;
  book?: WorldBookEntry;
  bookId: string | null;
  onPick: (id: string) => void;
  onChange: (recipe: (definition: WorkDefinition) => void) => void;
}) {
  const keywords = book?.conditions.find((condition) => condition.type === "keyword");
  return (
    <div className="form-grid">
      {draft.worldBook.length === 0 ? <p>这一版还没有世界书。用右侧助手新增。</p> : null}
      <div className="entry-list">
        {draft.worldBook.map((entry) => (
          <button key={entry.id} className={entry.id === bookId ? "active" : ""} type="button" onClick={() => onPick(entry.id)}>
            <strong>{entry.name}</strong>
            <br />
            <small>{entry.enabled ? "启用" : "停用"} · 条件 {entry.conditions.length} 条</small>
          </button>
        ))}
      </div>
      {book ? (
        <>
          <label className="field">
            <span>名称</span>
            <input
              value={book.name}
              onChange={(event) =>
                onChange((definition) => {
                  const found = definition.worldBook.find((entry) => entry.id === book.id);
                  if (found) found.name = event.target.value;
                })
              }
            />
          </label>
          <label className="field">
            <span>关键词（用顿号或逗号分隔，命中任一即算关键词条件通过）</span>
            <input
              value={keywords && keywords.type === "keyword" ? keywords.keywords.join("、") : ""}
              onChange={(event) =>
                onChange((definition) => {
                  const found = definition.worldBook.find((entry) => entry.id === book.id);
                  const condition = found?.conditions.find((item) => item.type === "keyword");
                  if (condition && condition.type === "keyword") {
                    condition.keywords = event.target.value
                      .split(/[、,，]/)
                      .map((word) => word.trim())
                      .filter(Boolean);
                  }
                })
              }
            />
          </label>
          <label className="field">
            <span>正文（只有命中后才会进入模型上下文）</span>
            <textarea
              value={book.content}
              onChange={(event) =>
                onChange((definition) => {
                  const found = definition.worldBook.find((entry) => entry.id === book.id);
                  if (found) found.content = event.target.value;
                })
              }
            />
          </label>
          <label className="field">
            <span>启用</span>
            <select
              value={book.enabled ? "yes" : "no"}
              onChange={(event) =>
                onChange((definition) => {
                  const found = definition.worldBook.find((entry) => entry.id === book.id);
                  if (found) found.enabled = event.target.value === "yes";
                })
              }
            >
              <option value="yes">启用</option>
              <option value="no">停用</option>
            </select>
          </label>
        </>
      ) : null}
    </div>
  );
}

function ActionList({ draft }: { draft: WorkDefinition }) {
  if (!draft.actions.length) return <p>这一版还没有场景动作。</p>;
  return (
    <div className="form-grid">
      {draft.actions.map((action) => (
        <article key={action.id} className="panel">
          <strong>
            {action.name} · {action.id}
          </strong>
          <p>{action.description}</p>
          <ul>
            {action.effects.map((effect, index) => (
              <li key={index}>{effect.type === "setFlag" ? `标志 ${effect.flag}=${effect.value}` : effect.text}</li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}

function ProposalCard({
  proposal,
  revision,
  busy,
  onApply,
  onReject,
}: {
  proposal: Proposal;
  revision: number;
  busy: boolean;
  onApply: () => void;
  onReject: () => void;
}) {
  const stale = proposal.status === "pending" && proposal.revision !== revision;
  return (
    <article className={`proposal ${proposal.status}`} data-testid={`proposal-${proposal.status}`}>
      <h3>{proposal.summary}</h3>
      <p className="meta">
        <span className={`tag ${proposal.status === "failed" ? "bad" : proposal.status === "applied" ? "good" : ""}`}>{statusLabel(proposal.status)}</span>
        {proposal.source === "model" ? "真实模型" : "确定性"} · 基于 {proposal.baseVersionId} · 修订号 {proposal.revision}
        {stale ? " · 与当前修订号不一致" : ""}
      </p>
      {proposal.located.length > 0 ? (
        <ul>
          {proposal.located.map((item) => (
            <li key={`${item.kind}-${item.id}`}>
              定位到{kindLabel(item.kind)}「{item.label}」：{item.reason}
            </li>
          ))}
        </ul>
      ) : null}
      {proposal.ops.length > 0 ? (
        <ul>
          {proposal.ops.map((op, index) => (
            <li key={index}>{describeOp(op)}</li>
          ))}
        </ul>
      ) : null}
      {proposal.notes.map((note) => (
        <p key={note} className="muted">
          {note}
        </p>
      ))}
      {proposal.failure ? (
        <div className="banner">
          {proposal.failure.message}
          <br />
          {proposal.failure.recovery}
        </div>
      ) : null}
      {proposal.status === "pending" ? (
        <div className="actions">
          <button className="btn btn-tiny btn-primary" type="button" disabled={busy} onClick={onApply}>
            应用
          </button>
          <button className="btn btn-tiny btn-ghost" type="button" disabled={busy} onClick={onReject}>
            放弃
          </button>
        </div>
      ) : null}
    </article>
  );
}

function statusLabel(status: Proposal["status"]): string {
  switch (status) {
    case "pending":
      return "待应用";
    case "applied":
      return "已写入";
    case "rejected":
      return "已放弃";
    case "failed":
      return "未写入";
  }
}

function kindLabel(kind: string): string {
  switch (kind) {
    case "page":
      return "页面";
    case "element":
      return "元素";
    case "action":
      return "动作";
    case "worldBook":
      return "世界书";
    default:
      return "对象";
  }
}

async function post(url: string, body: unknown): Promise<{
  ok: boolean;
  proposal?: Proposal;
  version?: { id: string; number: number };
  failure?: { message: string; recovery: string };
  project?: Project;
}> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return response.json();
}
