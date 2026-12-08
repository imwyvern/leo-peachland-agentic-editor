import { describeOp } from "./describe";
import {
  DM_PAGE_ID,
  LIVING_ROOM_ID,
  PRESETS,
  RITUAL_ENTRY_ID,
  SNACK_ACTION_ID,
  SNACK_ELEMENT_ID,
} from "./presets";
import type { EditOp, LocatedTarget, Page, ValidationIssue, WorkDefinition } from "./types";
import { applyOps } from "./validate";

export interface ScriptedPlan {
  located: LocatedTarget[];
  summary: string;
  ops: EditOp[];
  notes: string[];
  status: "pending" | "failed";
  validation: ValidationIssue[];
  failure?: { code: string; message: string; recovery: string };
}

function failed(
  code: string,
  message: string,
  recovery: string,
  located: LocatedTarget[] = [],
  ops: EditOp[] = [],
): ScriptedPlan {
  return {
    located,
    summary: message,
    ops,
    notes: [],
    status: "failed",
    validation: [{ code, message, recovery }],
    failure: { code, message, recovery },
  };
}

function pending(summary: string, located: LocatedTarget[], ops: EditOp[], notes: string[], definition: WorkDefinition): ScriptedPlan {
  const applied = applyOps(definition, ops);
  if (!applied.ok) {
    const first = applied.issues[0];
    return {
      located,
      summary,
      ops,
      notes,
      status: "failed",
      validation: applied.issues,
      failure: first,
    };
  }
  return {
    located,
    summary,
    ops,
    notes: notes.concat(ops.map(describeOp)),
    status: "pending",
    validation: [],
  };
}

function livingRoomPage(): Page {
  return {
    id: LIVING_ROOM_ID,
    kind: "scene",
    title: "客厅",
    subtitle: "环形灯还亮着，麦已经关了",
    background: "night-living-room",
    participantIds: [],
    elements: [
      { id: "prop-window", kind: "prop", label: "窗", hint: "对面楼还有几户灯", rect: { x: 8, y: 7, w: 84, h: 26 } },
      { id: "prop-fridge", kind: "prop", label: "冰箱", hint: "第二层是她的布丁", rect: { x: 5, y: 40, w: 16, h: 24 } },
      { id: "prop-sofa", kind: "prop", label: "沙发", hint: "毯子搭在扶手上", rect: { x: 6, y: 68, w: 36, h: 18 } },
      { id: "prop-light", kind: "prop", label: "环形灯", hint: "她忘了关", rect: { x: 58, y: 36, w: 16, h: 14 } },
      { id: "prop-desk", kind: "prop", label: "直播桌", hint: "折叠桌，对着窗", rect: { x: 46, y: 52, w: 48, h: 28 } },
      { id: "btn-fridge", kind: "button", label: "看看冰箱", slot: "dock", actionId: "peek_fridge" },
      {
        id: SNACK_ELEMENT_ID,
        kind: "button",
        label: "放下夜宵",
        slot: "dock",
        actionId: SNACK_ACTION_ID,
      },
      { id: "nav-back-dm", kind: "nav", label: "回到私信", slot: "header", targetPageId: DM_PAGE_ID },
    ],
  };
}

export function planInstruction(definition: WorkDefinition, instruction: string): ScriptedPlan {
  const text = instruction.trim();
  if (!text) {
    return failed("EMPTY", "指令是空的。", "写清楚要改页面、元素还是世界书。");
  }
  if (/open_fridge|不存在的动作/.test(text)) return planMissingAction(definition);
  if (/热区/.test(text) && /夜宵|按钮|桌面/.test(text)) return planHotzone(definition);
  if (/世界书/.test(text) && /演练|直播作息/.test(text)) return planProbe(definition);
  if (/世界书/.test(text)) return planWorldBook(definition);
  if (/客厅/.test(text)) return planLivingRoom(definition);
  return failed(
    "UNRECOGNIZED",
    "确定性提案器没有定位到修改对象。",
    "使用下方演示指令，或在配置了模型后改用「真实模型提案」。作品没有被改写。",
  );
}

function planLivingRoom(definition: WorkDefinition): ScriptedPlan {
  if (definition.pages.some((page) => page.id === LIVING_ROOM_ID)) {
    return failed(
      "ALREADY_IN_PLACE",
      "客厅已经在这部作品里。",
      "不需要再新增。可以试玩界面修改版，或继续把「放下夜宵」移到桌面热区。",
      [{ kind: "page", id: LIVING_ROOM_ID, label: "客厅", reason: "页面已存在，停止新增。" }],
    );
  }
  const dm = definition.pages.find((page) => page.id === DM_PAGE_ID);
  if (!dm) return failed("PAGE_NOT_FOUND", "找不到私信页，无法添加入口。", "先恢复带私信页的版本。");
  const ops: EditOp[] = [
    {
      op: "addAction",
      action: {
        id: SNACK_ACTION_ID,
        name: "放下夜宵",
        description: "把便利店夜宵放在直播桌上。回到私信后，会话里会留下这件事。",
        once: true,
        effects: [
          { type: "setFlag", flag: "snack_placed", value: true },
          { type: "appendEvent", text: "你把夜宵放在了直播桌上。塑料袋还带着便利店的热气。" },
        ],
      },
    },
    {
      op: "addAction",
      action: {
        id: "peek_fridge",
        name: "看看冰箱",
        description: "看一眼第二层，确认布丁还在，但不拿走。",
        once: false,
        effects: [{ type: "appendEvent", text: "你看了一眼冰箱。第二层的布丁还在，你没动。" }],
      },
    },
    { op: "addPage", page: livingRoomPage() },
    {
      op: "addElement",
      pageId: DM_PAGE_ID,
      element: {
        id: "nav-living",
        kind: "nav",
        label: "去客厅",
        slot: "header",
        targetPageId: LIVING_ROOM_ID,
      },
    },
  ];
  return pending(
    "从私信增加去客厅的入口，并新建可交互客厅。底部按钮「放下夜宵」绑定新动作 place_snack。",
    [
      { kind: "page", id: DM_PAGE_ID, label: dm.title, reason: "玩家目前从这里开始，入口要加在页头。" },
      { kind: "page", id: LIVING_ROOM_ID, label: "客厅", reason: "指令要求独立布局的新场景，作品里还没有这一页。" },
      { kind: "action", id: SNACK_ACTION_ID, label: "放下夜宵", reason: "按钮需要一个可复用的动作，而不是把结果写死在按钮上。" },
    ],
    ops,
    ["修改范围只含两个动作、一个场景页、私信页上的一个跳转。不会改写开场对白。"],
    definition,
  );
}

function planHotzone(definition: WorkDefinition): ScriptedPlan {
  const page = definition.pages.find((item) => item.elements.some((element) => element.id === SNACK_ELEMENT_ID));
  const element = page?.elements.find((item) => item.id === SNACK_ELEMENT_ID);
  if (!page || !element) {
    return failed(
      "ELEMENT_NOT_FOUND",
      "还没有「放下夜宵」这个元素。",
      "先让助手新增客厅和底部按钮，再做这次局部调整。",
    );
  }
  if (element.kind === "hotzone" && element.actionId === SNACK_ACTION_ID) {
    return failed(
      "ALREADY_IN_PLACE",
      "「放下夜宵」已经是桌面热区，并且仍绑定 place_snack。",
      "作品未改动。可以直接试玩，或到元素面板里改坐标。",
      [
        {
          kind: "element",
          id: element.id,
          label: element.label,
          reason: "局部调整的目标已经是热区。",
        },
      ],
    );
  }
  const ops: EditOp[] = [
    {
      op: "updateElement",
      pageId: page.id,
      elementId: element.id,
      patch: {
        kind: "hotzone",
        slot: null,
        label: "放下夜宵",
        hint: "桌面",
        actionId: element.actionId,
        rect: { x: 58, y: 58, w: 30, h: 16 },
      },
    },
  ];
  return pending(
    "只移动「放下夜宵」：离开底部按钮栏，变成直播桌面上的热区。动作 id 保持不变。",
    [
      {
        kind: "element",
        id: element.id,
        label: element.label,
        reason: `当前是${element.kind === "button" ? "底部按钮" : element.kind}，动作 ${element.actionId ?? "（空）"}。`,
      },
      {
        kind: "action",
        id: element.actionId ?? SNACK_ACTION_ID,
        label: "放下夜宵",
        reason: "局部调整复用这个动作，不新建第二套效果。",
      },
    ],
    ops,
    ["范围只有这一个元素的类型、位置和栏位。看看冰箱、返回私信和动作效果都不动。"],
    definition,
  );
}

function ritualEntry() {
  return {
    id: RITUAL_ENTRY_ID,
    name: "下播后的夜宵仪式",
    enabled: true,
    priority: 10,
    conditionMode: "all" as const,
    insertion: "system" as const,
    conditions: [
      {
        type: "keyword" as const,
        keywords: ["夜宵", "布丁", "饿", "吃", "热"],
        match: "any" as const,
      },
    ],
    content:
      "林晚星下播后不会主动承认饿。只有玩家这句里提到夜宵、布丁、饿、吃或热，才使用这套反应：先嘴硬，说对方乱放或多管闲事，停一下，再小声问是不是热的。若游玩状态 snack_placed 为真，她已经看见桌上的袋子，但不会先道谢。冰箱第二层的布丁仍然不许别人动。玩家没提食物时，不要表演这套仪式。",
  };
}

function planWorldBook(definition: WorkDefinition): ScriptedPlan {
  if (definition.worldBook.some((entry) => entry.id === RITUAL_ENTRY_ID)) {
    return failed(
      "ALREADY_IN_PLACE",
      "世界书「下播后的夜宵仪式」已经存在。",
      "在编辑器的世界书页直接改条件和正文，保存会生成新版本。不要重复新增。",
      [
        {
          kind: "worldBook",
          id: RITUAL_ENTRY_ID,
          label: "下播后的夜宵仪式",
          reason: "独立条目已在最终版里，条件是食物相关关键词。",
        },
      ],
    );
  }
  const ops: EditOp[] = [{ op: "addWorldBook", entry: ritualEntry() }];
  return pending(
    "新增独立世界书条目，仅当玩家当轮发言命中夜宵 / 布丁 / 饿 / 吃 / 热时注入系统提示。",
    [
      {
        kind: "worldBook",
        id: RITUAL_ENTRY_ID,
        label: "下播后的夜宵仪式",
        reason: "指令要的是一条带使用条件的新条目，不改角色卡上的常驻人设。",
      },
    ],
    ops,
    ["条目不常驻。未命中时不会出现在当轮模型上下文里。页面和动作都不改。"],
    definition,
  );
}

function planProbe(definition: WorkDefinition): ScriptedPlan {
  if (definition.worldBook.some((entry) => entry.id === "wb-probe")) {
    return failed("ALREADY_IN_PLACE", "演练条目已经添加过。", "把头顶回最终版即可，不必再写一次。");
  }
  const ops: EditOp[] = [
    {
      op: "addWorldBook",
      entry: {
        id: "wb-probe",
        name: "直播作息",
        enabled: true,
        priority: 1,
        conditionMode: "all",
        insertion: "system",
        conditions: [{ type: "keyword", keywords: ["演练口令"], match: "any" }],
        content: "这是冲突演练用的条目。玩家不说「演练口令」时不要注入，也不要影响林晚星的正式人设。",
      },
    },
  ];
  return pending(
    "准备一条可以通过校验的演练提案。先不要应用；用「模拟草稿变化」后再点应用，就会被拒绝。",
    [
      {
        kind: "worldBook",
        id: "wb-probe",
        label: "直播作息",
        reason: "需要一条合法改动，才能把失败留在应用阶段而不是校验阶段。",
      },
    ],
    ops,
    ["若直接应用，会多出一个几乎不会命中的条目，并生成新版本。演示冲突时不要点应用，除非已经模拟过草稿变化。"],
    definition,
  );
}

function planMissingAction(definition: WorkDefinition): ScriptedPlan {
  const page = definition.pages.find((item) => item.id === DM_PAGE_ID) ?? definition.pages[0];
  if (!page) return failed("PAGE_NOT_FOUND", "作品里没有页面。", "先恢复种子版本。");
  const ops: EditOp[] = [
    {
      op: "addElement",
      pageId: page.id,
      element: {
        id: "btn-open-fridge",
        kind: "button",
        label: "打开冰箱",
        slot: "dock",
        actionId: "open_fridge",
      },
    },
  ];
  const located: LocatedTarget[] = [
    {
      kind: "page",
      id: page.id,
      label: page.title,
      reason: "指令要把新按钮放进当前可编辑的页面。",
    },
    {
      kind: "action",
      id: "open_fridge",
      label: "open_fridge",
      reason: "在动作表里查找这个 id，没有找到。",
    },
  ];
  const applied = applyOps(definition, ops);
  const validation = applied.ok
    ? [failed("ACTION_NOT_FOUND", "校验器没有拦住不存在的动作。", "这是程序错误，不要应用。").validation[0]]
    : applied.issues;
  const first = validation[0];
  return {
    located,
    summary: "尝试把「打开冰箱」绑到动作 open_fridge。校验没有通过。",
    ops,
    notes: ["这条提案会保留在列表里，方便查看被拒绝的操作。应用按钮不可用。"],
    status: "failed",
    validation,
    failure: first,
  };
}

export function matchesScriptedPreset(instruction: string): boolean {
  const text = instruction.trim();
  return (
    text === PRESETS.livingRoom ||
    text === PRESETS.hotzone ||
    text === PRESETS.worldBook ||
    text === PRESETS.missingAction ||
    text === PRESETS.probe ||
    /客厅|热区|世界书|open_fridge|不存在的动作/.test(text)
  );
}
