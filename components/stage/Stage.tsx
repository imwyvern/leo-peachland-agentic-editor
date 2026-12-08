"use client";

import { useEffect, useRef, useState } from "react";
import type { PlayState, TranscriptMessage, WorkDefinition } from "@/lib/types";

interface StageProps {
  definition: WorkDefinition;
  state: PlayState;
  mode: "play" | "preview";
  selectedElementId?: string | null;
  busy?: boolean;
  notice?: string;
  suggestions?: string[];
  onNavigate?: (pageId: string) => void;
  onAction?: (actionId: string) => void;
  onSend?: (text: string) => void;
  onSelectElement?: (elementId: string) => void;
}

export function Phone({ caption, children }: { caption?: string; children: React.ReactNode }) {
  return (
    <div className="phone-column">
      <div>
        {caption ? <p className="phone-caption">{caption}</p> : null}
        <div className="phone">
          <div className="phone-screen">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function Stage(props: StageProps) {
  const page = props.definition.pages.find((item) => item.id === props.state.currentPageId);
  if (!page) return <p className="preview-note">这个版本里没有页面 {props.state.currentPageId}。</p>;
  if (page.kind === "scene") return <SceneStage {...props} />;
  return <DmStage {...props} />;
}

function DmStage({ definition, state, mode, busy, suggestions, onNavigate, onSend }: StageProps) {
  const page = definition.pages.find((item) => item.id === state.currentPageId)!;
  const speaker = definition.characters.find((item) => page.participantIds.includes(item.id)) ?? definition.characters[0];
  const navs = page.elements.filter((element) => element.kind === "nav" && element.slot === "header");
  const endRef = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [state.history.length]);

  return (
    <section className="dm" data-testid="dm-thread">
      <header className="dm-top">
        <div className="avatar" style={{ background: speaker?.avatarColor ?? "#e07a5f" }}>
          {speaker?.name.slice(0, 1) ?? "晚"}
        </div>
        <div className="who">
          <strong>{page.title}</strong>
          <small>{page.subtitle || speaker?.title}</small>
        </div>
        {navs.map((element) => (
          <button
            key={element.id}
            type="button"
            className="nav-pill"
            data-testid="nav-living"
            onClick={() => element.targetPageId && onNavigate?.(element.targetPageId)}
          >
            {element.label}
          </button>
        ))}
      </header>
      <div className="thread" aria-live="polite">
        {state.history.map((message) => (
          <Message key={message.id} message={message} speakerName={speaker?.name ?? "林晚星"} />
        ))}
        <div ref={endRef} />
      </div>
      <div className="composer">
        {mode === "preview" ? (
          <p className="preview-note">这里只预览布局和入口。对白、世界书和当轮上下文到试玩里看。</p>
        ) : (
          <>
            {suggestions && suggestions.length > 0 ? (
              <div className="chips">
                {suggestions.map((suggestion) => (
                  <button key={suggestion} type="button" onClick={() => onSend?.(suggestion)} disabled={busy}>
                    {suggestion}
                  </button>
                ))}
              </div>
            ) : null}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!text.trim() || busy) return;
                onSend?.(text);
                setText("");
              }}
            >
              <input
                aria-label="私信"
                value={text}
                placeholder="回林晚星"
                onChange={(event) => setText(event.target.value)}
              />
              <button className="send" type="submit" disabled={busy}>
                发送
              </button>
            </form>
          </>
        )}
      </div>
    </section>
  );
}

function Message({ message, speakerName }: { message: TranscriptMessage; speakerName: string }) {
  if (message.role === "event") {
    return (
      <div className="event-card" data-testid="scene-event">
        客厅里的事
        <br />
        {message.text}
      </div>
    );
  }
  if (message.role === "system") return <div className="sys-note">{message.text}</div>;
  const mine = message.role === "player";
  return (
    <div className={`bubble ${mine ? "player" : "character"}`}>
      <span className="name">{mine ? "我" : speakerName}</span>
      {message.text}
    </div>
  );
}

function SceneStage({ definition, state, notice, selectedElementId, onNavigate, onAction, onSelectElement }: StageProps) {
  const page = definition.pages.find((item) => item.id === state.currentPageId)!;
  const navs = page.elements.filter((element) => element.kind === "nav");
  const props = page.elements.filter((element) => element.rect && element.kind === "prop");
  const zones = page.elements.filter((element) => element.rect && element.kind === "hotzone");
  const dock = page.elements.filter((element) => element.kind === "button");
  return (
    <section className={`scene bg-${page.background}`} data-testid="living-room">
      <header className="scene-top">
        {navs.map((element) => (
          <button
            key={element.id}
            type="button"
            className="nav-pill secondary"
            onClick={() => element.targetPageId && onNavigate?.(element.targetPageId)}
          >
            {element.label}
          </button>
        ))}
        <div className="who">
          <strong>{page.title}</strong>
          <small>{page.subtitle}</small>
        </div>
      </header>
      <div className="scene-canvas">
        {props.map((element) => (
          <div
            key={element.id}
            className={`prop skin-${element.id} ${selectedElementId === element.id ? "selected" : ""}`}
            style={box(element.rect!)}
            onClick={() => onSelectElement?.(element.id)}
          >
            <span>{element.label}</span>
          </div>
        ))}
        {zones.map((element) => {
          const done = Boolean(element.actionId && state.consumedActions.includes(element.actionId));
          return (
            <button
              key={element.id}
              type="button"
              className={`hotzone ${selectedElementId === element.id ? "selected" : ""}`}
              style={box(element.rect!)}
              data-testid={element.id === "btn-snack" ? "hotzone-snack" : undefined}
              onClick={() => {
                onSelectElement?.(element.id);
                if (element.actionId) onAction?.(element.actionId);
              }}
            >
              <span>{done ? "已经放下" : element.hint || "热区"}</span>
              <strong>{element.label}</strong>
            </button>
          );
        })}
        {state.flags.snack_placed ? (
          <div className="snack-bag" data-testid="snack-bag">
            夜宵
          </div>
        ) : null}
        {notice ? <div className="toast">{notice}</div> : null}
      </div>
      {dock.length > 0 ? (
        <div className="dock">
          {dock.map((element) => (
            <button
              key={element.id}
              type="button"
              className={element.actionId === "place_snack" ? "" : "secondary"}
              data-testid={element.id === "btn-snack" ? "button-snack" : undefined}
              onClick={() => {
                onSelectElement?.(element.id);
                if (element.actionId) onAction?.(element.actionId);
              }}
            >
              {element.actionId && state.consumedActions.includes(element.actionId) ? `${element.label} · 已完成` : element.label}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function box(rect: { x: number; y: number; w: number; h: number }) {
  return { left: `${rect.x}%`, top: `${rect.y}%`, width: `${rect.w}%`, height: `${rect.h}%` };
}
