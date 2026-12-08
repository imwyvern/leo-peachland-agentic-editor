import type {
  ModelContext,
  PlayState,
  TranscriptMessage,
  WorkDefinition,
  WorldBookCondition,
  WorldBookEntry,
  WorldBookJudgement,
} from "./types";

const HISTORY_LIMIT = 20;

function conditionResult(
  condition: WorldBookCondition,
  playerText: string,
  state: PlayState,
): { ok: boolean; reason: string } {
  if (condition.type === "keyword") {
    const found = condition.keywords.filter((word) => playerText.includes(word));
    const mode = condition.match ?? "any";
    const ok = mode === "all" ? found.length === condition.keywords.length : found.length > 0;
    if (ok) return { ok: true, reason: `关键词命中「${found.join("、")}」` };
    return { ok: false, reason: `关键词未出现（${condition.keywords.join("/")}）` };
  }
  if (condition.type === "flag") {
    const actual = Boolean(state.flags[condition.flag]);
    if (actual === condition.equals) return { ok: true, reason: `状态 ${condition.flag}=${actual}` };
    return { ok: false, reason: `状态 ${condition.flag} 为 ${actual}，条件要求 ${condition.equals}` };
  }
  if (state.currentPageId === condition.pageId) return { ok: true, reason: `当前页面是 ${condition.pageId}` };
  return { ok: false, reason: `当前页面不是 ${condition.pageId}` };
}

export function judgeWorldBook(definition: WorkDefinition, state: PlayState, playerText: string): WorldBookJudgement[] {
  return definition.worldBook
    .map((entry) => judgeEntry(entry, state, playerText))
    .sort((a, b) => b.priority - a.priority);
}

function judgeEntry(entry: WorldBookEntry, state: PlayState, playerText: string): WorldBookJudgement {
  if (!entry.enabled) {
    return { id: entry.id, name: entry.name, hit: false, reason: "条目已停用", priority: entry.priority };
  }
  const parts = entry.conditions.map((condition) => conditionResult(condition, playerText, state));
  const hit = entry.conditionMode === "any" ? parts.some((part) => part.ok) : parts.every((part) => part.ok);
  const detail = parts.map((part) => part.reason).join("；");
  return {
    id: entry.id,
    name: entry.name,
    hit,
    reason: hit ? `注入：${detail}` : `未注入：${detail}`,
    content: hit ? entry.content : undefined,
    priority: entry.priority,
  };
}

function mapHistory(message: TranscriptMessage): { role: "user" | "assistant"; content: string } | null {
  if (message.role === "system") return null;
  if (message.role === "character") return { role: "assistant", content: message.text };
  if (message.role === "event") return { role: "user", content: `[场景记录] ${message.text}` };
  return { role: "user", content: message.text };
}

export function buildModelContext(definition: WorkDefinition, state: PlayState, playerText: string): ModelContext {
  const evaluated = judgeWorldBook(definition, state, playerText);
  const included = evaluated.filter((entry) => entry.hit);
  const character = definition.characters[0];
  const page = definition.pages.find((item) => item.id === state.currentPageId);
  const events = state.history.filter((message) => message.role === "event").slice(-6).map((message) => message.text);
  const flagLines = Object.keys(state.flags).length
    ? Object.entries(state.flags)
        .map(([key, value]) => `${key}: ${value}`)
        .join("\n")
    : "（尚无标志）";
  const bookSection = included.length
    ? included.map((entry) => `## ${entry.name}\n${entry.content}`).join("\n\n")
    : "本轮没有命中的世界书条目。不要假装读到了未列出的仪式或隐藏设定。";

  const system = [
    "# 角色",
    character
      ? `你是${character.name}，${character.title}。\n${character.persona}\n关系：${character.relationship}`
      : "你是作品中的角色。",
    "# 说话",
    character?.speechStyle ?? "用中文说短句。",
    "只输出角色对白，不要写旁白，不要代替玩家行动，不要解释系统。",
    "# 世界设定",
    `${definition.setting.time}，${definition.setting.place}。${definition.setting.summary}`,
    "# 当前页面",
    page ? `${page.title}（${page.kind === "dm" ? "私信" : "场景"}）` : state.currentPageId,
    "# 游玩状态",
    "以下状态每次组上下文都会带上，和世界书是否命中无关。",
    flagLines,
    events.length ? `最近的场景事件：\n${events.map((event) => `- ${event}`).join("\n")}` : "最近没有场景事件。",
    "# 世界书",
    "下面只列出本轮命中使用条件的条目。未命中的条目没有放进这段提示。",
    bookSection,
  ].join("\n\n");

  const history = state.history
    .slice(-HISTORY_LIMIT)
    .map(mapHistory)
    .filter((item): item is { role: "user" | "assistant"; content: string } => Boolean(item));

  const messages: ModelContext["messages"] = [{ role: "system", content: system }, ...history];
  const last = messages[messages.length - 1];
  if (!last || last.role !== "user" || last.content !== playerText) {
    messages.push({ role: "user", content: playerText });
  }

  return {
    pageId: state.currentPageId,
    messages,
    worldBook: { evaluated },
    state: { flags: { ...state.flags }, recentEvents: events },
    historyPolicy: `会话保留全文。发给模型的对白只取最近 ${HISTORY_LIMIT} 条；场景事件另外摘要在系统提示的游玩状态里。世界书只看玩家这一句，不因更早的句子反复命中。`,
  };
}

export function scriptedReply(context: ModelContext, playerText: string): string {
  const hit = context.worldBook.evaluated.some((entry) => entry.hit);
  const placed = Boolean(context.state.flags.snack_placed);
  if (hit && placed) return "……你又乱放。桌上那个，热的吗。";
  if (hit) return "别提这个。布丁还在第二层，谁也不许动。";
  if (/灯|客厅/.test(playerText) && placed) return "灯我知道。桌上那个袋子我也看见了，别等我先道谢。";
  if (/灯|客厅/.test(playerText)) return "环形灯关一下就行。我洗完澡出来。";
  if (/直播|顺利|卡/.test(playerText)) return "今天还行，没卡。你不用每天问这个。";
  if (/睡|晚安/.test(playerText)) return "你先睡。我开着麦的时候别敲墙。";
  if (placed) return "嗯。我下播了。桌上的东西我等下自己看，你别站在门口。";
  return "嗯。我下播了。有事说事，别发一串句号。";
}
