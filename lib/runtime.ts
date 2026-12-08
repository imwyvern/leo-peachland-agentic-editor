import { buildModelContext, scriptedReply } from "./context";
import type { PlaySession, PlayState, TranscriptMessage, TurnRecord, WorkDefinition } from "./types";

export interface StepResult {
  state: PlayState;
  error?: string;
  notice?: string;
}

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function freshState(definition: WorkDefinition): PlayState {
  return {
    currentPageId: definition.opening.pageId,
    flags: {},
    consumedActions: [],
    history: definition.opening.messages.map((message) => ({ ...message })),
  };
}

export function navigate(definition: WorkDefinition, state: PlayState, pageId: string): StepResult {
  const current = definition.pages.find((page) => page.id === state.currentPageId);
  const target = definition.pages.find((page) => page.id === pageId);
  if (!current || !target) {
    return { state, error: "页面不存在，无法跳转。" };
  }
  const link = current.elements.find((element) => element.kind === "nav" && element.targetPageId === pageId);
  if (!link) {
    return { state, error: `当前页面没有前往「${target.title}」的入口。` };
  }
  return { state: { ...state, currentPageId: pageId } };
}

export function performAction(definition: WorkDefinition, state: PlayState, actionId: string): StepResult {
  const action = definition.actions.find((item) => item.id === actionId);
  if (!action) return { state, error: `动作 ${actionId} 不在这个版本里。` };
  const bound = definition.pages
    .find((page) => page.id === state.currentPageId)
    ?.elements.some((element) => element.actionId === actionId);
  if (!bound) return { state, error: "当前页面没有绑定这个动作的元素。" };
  if (action.once && state.consumedActions.includes(actionId)) {
    return { state, notice: `「${action.name}」已经做过了。` };
  }
  const next: PlayState = {
    ...state,
    flags: { ...state.flags },
    history: state.history.slice(),
    consumedActions: state.consumedActions.slice(),
  };
  for (const effect of action.effects) {
    if (effect.type === "setFlag") next.flags[effect.flag] = effect.value;
    if (effect.type === "appendEvent") {
      const event: TranscriptMessage = { id: uid("evt"), role: "event", text: effect.text };
      next.history.push(event);
    }
  }
  next.consumedActions.push(actionId);
  return { state: next, notice: action.name };
}

export async function speak(
  definition: WorkDefinition,
  session: PlaySession,
  playerText: string,
  complete?: (messages: { role: "system" | "user" | "assistant"; content: string }[]) => Promise<{ text: string; model: string }>,
): Promise<{ session: PlaySession; turn: TurnRecord }> {
  const text = playerText.trim();
  const history = session.history.concat({ id: uid("player"), role: "player", text });
  const state: PlayState = { ...session, history };
  const context = buildModelContext(definition, state, text);
  let reply = "";
  let provider: TurnRecord["provider"] = "scripted";
  let model = "scripted-roommate-v1";
  let error: string | undefined;
  if (complete) {
    try {
      const result = await complete(context.messages);
      reply = result.text.trim();
      provider = "openai";
      model = result.model;
    } catch (caught) {
      error = caught instanceof Error ? caught.message : "模型调用失败";
      reply = scriptedReply(context, text);
      provider = "scripted";
      model = "scripted-roommate-v1";
    }
  } else {
    reply = scriptedReply(context, text);
  }
  const turn: TurnRecord = {
    id: uid("turn"),
    playerText: text,
    reply,
    provider,
    model,
    context,
    createdAt: new Date().toISOString(),
    error,
  };
  const next: PlaySession = {
    ...session,
    history: history.concat({ id: uid("reply"), role: "character", speakerId: definition.characters[0]?.id, text: reply }),
    turns: session.turns.concat(turn),
  };
  return { session: next, turn };
}
