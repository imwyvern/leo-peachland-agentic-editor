export const PRESETS = {
  livingRoom:
    "增加一个可交互的客厅，以及从私信进入客厅的入口。客厅要有独立布局，并用底部按钮完成「放下夜宵」。",
  hotzone: "把「放下夜宵」从按钮移到桌面热区，仍然执行原来的动作。",
  worldBook:
    "新增一条独立的世界书条目「下播后的夜宵仪式」，使用条件是玩家消息里出现夜宵、布丁、饿、吃或热。",
  missingAction: "把冰箱元素绑定到动作 open_fridge。",
  probe:
    "新增一条演练用世界书「直播作息」，只有玩家说出演练口令时才注入。用来演示草稿冲突，不要把它当成正式设定。",
} as const;

export const RITUAL_ENTRY_ID = "wb-snack-ritual";
export const SNACK_ACTION_ID = "place_snack";
export const DM_PAGE_ID = "dm";
export const LIVING_ROOM_ID = "living-room";
export const SNACK_ELEMENT_ID = "btn-snack";
