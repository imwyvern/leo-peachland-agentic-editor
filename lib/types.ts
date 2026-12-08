export type ElementKind = "button" | "hotzone" | "prop" | "nav" | "text";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Character {
  id: string;
  name: string;
  title: string;
  persona: string;
  speechStyle: string;
  relationship: string;
  avatarColor: string;
}

export interface Setting {
  time: string;
  place: string;
  summary: string;
}

export interface Asset {
  id: string;
  name: string;
  kind: string;
  note: string;
}

export type ActionEffect =
  | { type: "setFlag"; flag: string; value: boolean }
  | { type: "appendEvent"; text: string };

export interface GameAction {
  id: string;
  name: string;
  description: string;
  once: boolean;
  effects: ActionEffect[];
}

export interface PageElement {
  id: string;
  kind: ElementKind;
  label: string;
  actionId?: string;
  targetPageId?: string;
  rect?: Rect;
  slot?: "header" | "dock";
  hint?: string;
}

export interface Page {
  id: string;
  kind: "dm" | "scene";
  title: string;
  subtitle?: string;
  background: string;
  participantIds: string[];
  elements: PageElement[];
}

export type WorldBookCondition =
  | { type: "keyword"; keywords: string[]; match?: "any" | "all" }
  | { type: "flag"; flag: string; equals: boolean }
  | { type: "page"; pageId: string };

export interface WorldBookEntry {
  id: string;
  name: string;
  content: string;
  enabled: boolean;
  priority: number;
  conditionMode: "all" | "any";
  insertion: "system";
  conditions: WorldBookCondition[];
}

export interface TranscriptMessage {
  id: string;
  role: "character" | "player" | "system" | "event";
  speakerId?: string;
  text: string;
}

export interface WorkDefinition {
  id: string;
  title: string;
  logline: string;
  setting: Setting;
  characters: Character[];
  opening: {
    pageId: string;
    messages: TranscriptMessage[];
  };
  pages: Page[];
  actions: GameAction[];
  worldBook: WorldBookEntry[];
  assets: Asset[];
}

export type ElementPatch = Partial<Omit<PageElement, "id" | "slot">> & {
  slot?: PageElement["slot"] | null;
};

export type EditOp =
  | { op: "addPage"; page: Page }
  | { op: "addElement"; pageId: string; element: PageElement }
  | { op: "updateElement"; pageId: string; elementId: string; patch: ElementPatch }
  | { op: "addAction"; action: GameAction }
  | { op: "addWorldBook"; entry: WorldBookEntry }
  | { op: "updateWorldBook"; entryId: string; patch: Partial<WorldBookEntry> };

export interface LocatedTarget {
  kind: "page" | "element" | "action" | "worldBook" | "character";
  id: string;
  label: string;
  reason: string;
}

export interface ValidationIssue {
  code: string;
  message: string;
  recovery: string;
  path?: string;
}

export interface Proposal {
  id: string;
  baseVersionId: string;
  revision: number;
  instruction: string;
  located: LocatedTarget[];
  summary: string;
  ops: EditOp[];
  notes: string[];
  createdAt: string;
  source: "scripted" | "model";
  status: "pending" | "applied" | "rejected" | "failed";
  validation: ValidationIssue[];
  failure?: { code: string; message: string; recovery: string };
  resultVersionId?: string;
}

export interface WorkVersion {
  id: string;
  number: number;
  label: string;
  summary: string;
  parentId: string | null;
  createdAt: string;
  definition: WorkDefinition;
  origin?: {
    instruction: string;
    located: LocatedTarget[];
    summary: string;
    source: string;
  };
}

export interface Project {
  id: string;
  title: string;
  revision: number;
  headVersionId: string;
  versions: WorkVersion[];
  proposals: Proposal[];
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface WorldBookJudgement {
  id: string;
  name: string;
  hit: boolean;
  reason: string;
  content?: string;
  priority: number;
}

export interface ModelContext {
  pageId: string;
  messages: ChatMessage[];
  worldBook: {
    evaluated: WorldBookJudgement[];
  };
  state: {
    flags: Record<string, boolean>;
    recentEvents: string[];
  };
  historyPolicy: string;
}

export interface TurnRecord {
  id: string;
  playerText: string;
  reply: string;
  provider: "openai" | "scripted";
  model: string;
  context: ModelContext;
  createdAt: string;
  error?: string;
}

export interface PlayState {
  flags: Record<string, boolean>;
  history: TranscriptMessage[];
  consumedActions: string[];
  currentPageId: string;
}

export interface PlaySession extends PlayState {
  id: string;
  versionId: string;
  versionLabel: string;
  versionNumber: number;
  turns: TurnRecord[];
  createdAt: string;
}

export interface StoreData {
  project: Project;
  sessions: PlaySession[];
}
