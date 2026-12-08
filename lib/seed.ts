import { planInstruction } from "./plans";
import { DM_PAGE_ID, PRESETS } from "./presets";
import type { StoreData, WorkDefinition, WorkVersion } from "./types";
import { applyOps } from "./validate";

const CHARACTER_ID = "lin-wanxing";

export function initialDefinition(): WorkDefinition {
  return {
    id: "roommate-streamer",
    title: "我的合租室友是主播",
    logline: "凌晨一点，刚下播的室友在私信里留了两句话。客厅的灯还亮着。",
    setting: {
      time: "工作日凌晨一点",
      place: "城东旧小区的两室一厅",
      summary:
        "客厅靠窗是林晚星的折叠直播桌，环形灯白天也立在那里。冰箱是合租的，第二层口头上归她。她刚下播，浴室的灯亮着，人还没回到私信。",
    },
    characters: [
      {
        id: CHARACTER_ID,
        name: "林晚星",
        title: "合租室友 · 夜间游戏主播",
        persona:
          "22 岁，住次卧，兼做直播间。傍晚到凌晨播竞技游戏，白天睡觉。镜头前语速快，下播后私信很短，习惯用句号，不喜欢被叫「主播小姐」。她在意室友是不是把她当空气，但不会直接问。冰箱第二层的布丁是她的，谁动她会记很久。",
        speechStyle: "句子短。先否认，再补半句真话。少用感叹号和表情。每次一两句到三句。",
        relationship: "合租第四个月。玩家常熬夜，偶尔给她留吃的。两个人都还没把这层关系说破。",
        avatarColor: "#e07a5f",
      },
    ],
    opening: {
      pageId: DM_PAGE_ID,
      messages: [
        {
          id: "open-1",
          role: "character",
          speakerId: CHARACTER_ID,
          text: "下播了。你要是还醒着，别等我，我冲个澡。",
        },
        {
          id: "open-2",
          role: "character",
          speakerId: CHARACTER_ID,
          text: "客厅那盏环形灯我忘了关。冰箱第二层的布丁不是给你的。",
        },
        {
          id: "open-3",
          role: "system",
          text: "你可以继续回她。",
        },
      ],
    },
    pages: [
      {
        id: DM_PAGE_ID,
        kind: "dm",
        title: "林晚星",
        subtitle: "刚刚下播",
        background: "dm-paper",
        participantIds: [CHARACTER_ID],
        elements: [],
      },
    ],
    actions: [],
    worldBook: [],
    assets: [
      { id: "asset-light", name: "环形灯", kind: "prop", note: "对着折叠桌，下播后经常忘关。" },
      { id: "asset-snack", name: "便利店夜宵", kind: "prop", note: "玩家可以放在直播桌上，袋子还是热的。" },
      { id: "asset-pudding", name: "布丁", kind: "prop", note: "冰箱第二层，林晚星的，不能动。" },
      { id: "asset-mic", name: "直播麦", kind: "prop", note: "已经关掉，还摆在桌上。" },
    ],
  };
}

function mustApply(definition: WorkDefinition, instruction: string): WorkDefinition {
  const plan = planInstruction(definition, instruction);
  if (plan.status !== "pending") {
    throw new Error(`种子提案失败：${plan.failure?.message ?? plan.summary}`);
  }
  const applied = applyOps(definition, plan.ops);
  if (!applied.ok) throw new Error(applied.issues.map((item) => item.message).join("；"));
  return applied.definition;
}

export function seedStore(): StoreData {
  const v1 = initialDefinition();
  const v2 = mustApply(v1, PRESETS.livingRoom);
  const v3 = mustApply(v2, PRESETS.hotzone);
  const v4 = mustApply(v3, PRESETS.worldBook);
  const living = planInstruction(v1, PRESETS.livingRoom);
  const hotzone = planInstruction(v2, PRESETS.hotzone);
  const book = planInstruction(v3, PRESETS.worldBook);
  const versions: WorkVersion[] = [
    {
      id: "ver-1",
      number: 1,
      label: "初始版",
      summary: "只有和林晚星的私信。没有客厅，也没有世界书。",
      parentId: null,
      createdAt: "2026-04-01T12:00:00.000Z",
      definition: v1,
    },
    {
      id: "ver-2",
      number: 2,
      label: "界面修改版",
      summary: "私信可以进客厅。放下夜宵是底部按钮。",
      parentId: "ver-1",
      createdAt: "2026-04-02T12:00:00.000Z",
      definition: v2,
      origin: {
        instruction: PRESETS.livingRoom,
        located: living.located,
        summary: living.summary,
        source: "seed",
      },
    },
    {
      id: "ver-3",
      number: 3,
      label: "局部调整版",
      summary: "放下夜宵改到桌面热区，动作仍是 place_snack。",
      parentId: "ver-2",
      createdAt: "2026-04-03T12:00:00.000Z",
      definition: v3,
      origin: {
        instruction: PRESETS.hotzone,
        located: hotzone.located,
        summary: hotzone.summary,
        source: "seed",
      },
    },
    {
      id: "ver-4",
      number: 4,
      label: "最终版",
      summary: "保留客厅热区，并加上带关键词条件的世界书。",
      parentId: "ver-3",
      createdAt: "2026-04-04T12:00:00.000Z",
      definition: v4,
      origin: {
        instruction: PRESETS.worldBook,
        located: book.located,
        summary: book.summary,
        source: "seed",
      },
    },
  ];
  return {
    project: {
      id: "work-roommate",
      title: "我的合租室友是主播",
      revision: 4,
      headVersionId: "ver-4",
      versions,
      proposals: [],
    },
    sessions: [],
  };
}
