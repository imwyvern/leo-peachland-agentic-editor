import type { EditOp, ElementPatch } from "./types";

function patchText(patch: ElementPatch): string {
  const parts: string[] = [];
  if (patch.kind) parts.push(`类型改为${kindName(patch.kind)}`);
  if (patch.slot === null) parts.push("离开底部按钮栏");
  if (patch.rect) parts.push("放到桌面坐标");
  if (patch.actionId) parts.push(`绑定动作 ${patch.actionId}`);
  if (patch.label) parts.push(`标签「${patch.label}」`);
  if (patch.targetPageId) parts.push(`指向页面 ${patch.targetPageId}`);
  return parts.join("，") || "更新字段";
}

function kindName(kind: string): string {
  switch (kind) {
    case "button":
      return "按钮";
    case "hotzone":
      return "热区";
    case "nav":
      return "跳转";
    case "prop":
      return "布景";
    case "text":
      return "文字";
    default:
      return kind;
  }
}

export function describeOp(op: EditOp): string {
  switch (op.op) {
    case "addPage":
      return `新增${op.page.kind === "scene" ? "场景" : "页面"}「${op.page.title}」`;
    case "addElement":
      return `在「${op.pageId}」加入${kindName(op.element.kind)}「${op.element.label}」${
        op.element.actionId ? `，动作 ${op.element.actionId}` : ""
      }${op.element.targetPageId ? `，前往 ${op.element.targetPageId}` : ""}`;
    case "updateElement":
      return `调整「${op.pageId} / ${op.elementId}」：${patchText(op.patch)}`;
    case "addAction":
      return `新增动作「${op.action.name}」（${op.action.id}）`;
    case "addWorldBook":
      return `新增世界书「${op.entry.name}」`;
    case "updateWorldBook":
      return `修改世界书「${op.entryId}」`;
    default:
      return "未知操作";
  }
}
