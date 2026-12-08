"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Phone, Stage } from "@/components/stage/Stage";
import type { ModelContext, PlaySession, Project, TurnRecord } from "@/lib/types";

const SUGGESTIONS = ["夜宵还热着，你吃不吃", "今天直播顺利吗", "在吗"];

export default function PlayApp() {
  const params = useSearchParams();
  const requested = params.get("v") || "ver-4";
  const [project, setProject] = useState<Project | null>(null);
  const [session, setSession] = useState<PlaySession | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSession(null);
    fetch("/api/project")
      .then((response) => response.json())
      .then(async (data: { project: Project }) => {
        if (cancelled) return;
        setProject(data.project);
        const versionId = data.project.versions.some((version) => version.id === requested)
          ? requested
          : data.project.headVersionId;
        const started = await fetch("/api/play", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "start", versionId }),
        }).then((response) => response.json());
        if (!cancelled) setSession(started.session);
      })
      .catch(() => {
        if (!cancelled) setNotice("试玩没有打开。确认服务已启动后刷新。");
      });
    return () => {
      cancelled = true;
    };
  }, [requested]);

  async function call(body: Record<string, string>) {
    if (!session) return;
    setBusy(true);
    setNotice("");
    try {
      const data = await fetch("/api/play", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, sessionId: session.id }),
      }).then((response) => response.json());
      if (data.session) setSession(data.session);
      if (data.error) setNotice(data.error);
      else if (data.notice) setNotice(data.notice);
      if (data.turn?.error) setNotice(`模型没有连上，这轮改用确定性对白。${data.turn.error}`);
    } finally {
      setBusy(false);
    }
  }

  const version = project?.versions.find((item) => item.id === session?.versionId);
  const last = session?.turns.at(-1);

  return (
    <main className="play-page">
      <header className="play-top">
        <div>
          <p className="eyebrow">
            <a href="/">夜谈</a> · 试玩
          </p>
          <h1>{version ? `${version.label} · v${version.number}` : "正在读取版本"}</h1>
          <p className="muted">{version?.summary}</p>
        </div>
        <div className="version-jump">
          {(project?.versions ?? []).map((item) => (
            <a key={item.id} className="btn btn-tiny btn-ghost" href={`/play?v=${item.id}`}>
              {item.label}
            </a>
          ))}
          <a className="btn btn-tiny" href="/editor">
            回编辑器
          </a>
        </div>
      </header>
      <div className="play-layout">
        <Phone caption="手机宽度 390">
          {session && version ? (
            <Stage
              definition={version.definition}
              state={session}
              mode="play"
              busy={busy}
              notice={notice}
              suggestions={SUGGESTIONS}
              onNavigate={(pageId) => call({ action: "go", pageId })}
              onAction={(actionId) => call({ action: "act", actionId })}
              onSend={(text) => call({ action: "say", text })}
            />
          ) : (
            <p className="boot">正在铺开这一版…</p>
          )}
        </Phone>
        <Inspector session={session} turn={last} />
      </div>
    </main>
  );
}

function Inspector({ session, turn }: { session: PlaySession | null; turn?: TurnRecord }) {
  return (
    <aside className="inspector panel" data-testid="context-panel">
      <h2>当轮上下文</h2>
      <p className="muted">
        作品定义来自你打开的版本，不会被试玩改写。会话历史和标志放在这次试玩里。下面是上一轮真正组装、准备送给模型的内容。
      </p>
      {session ? (
        <p>
          <span className="tag">页面 {session.currentPageId}</span>
          <span className="tag">{session.flags.snack_placed ? "夜宵已放下" : "还没放夜宵"}</span>
        </p>
      ) : null}
      {!turn ? (
        <p>先在私信里发一句。命中和未命中都会留下判定，包括没注入的原因。</p>
      ) : (
        <ContextDetails turn={turn} />
      )}
    </aside>
  );
}

function ContextDetails({ turn }: { turn: TurnRecord }) {
  const context: ModelContext = turn.context;
  return (
    <div>
      <p>
        <span className={`tag ${turn.provider === "openai" ? "good" : ""}`}>
          {turn.provider === "openai" ? `真实模型 · ${turn.model}` : "确定性对白 · 未调用模型"}
        </span>
      </p>
      {turn.error ? <p className="banner">{turn.error}</p> : null}
      <p className="muted">{context.historyPolicy}</p>
      <p className="muted">确定性对白只根据「有没有注入」和游玩状态换句子，不阅读正文。正文仍写在下面，真实模型会读到它。</p>
      {context.worldBook.evaluated.map((entry) => (
        <div key={entry.id} className="judge" data-testid={`worldbook-${entry.id}`} data-hit={entry.hit ? "yes" : "no"}>
          <strong>{entry.name}</strong>
          <span className={`tag ${entry.hit ? "good" : "bad"}`}>{entry.hit ? "已进入上下文" : "未进入"}</span>
          <p>{entry.reason}</p>
        </div>
      ))}
      {context.worldBook.evaluated.length === 0 ? <p>这一版没有世界书条目。</p> : null}
      <details open>
        <summary>系统提示（含世界设定、状态、命中的世界书）</summary>
        <pre className="context-block">{context.messages[0]?.content}</pre>
      </details>
      <details>
        <summary>完整 messages JSON</summary>
        <pre className="context-block">{JSON.stringify(context.messages, null, 2)}</pre>
      </details>
    </div>
  );
}
