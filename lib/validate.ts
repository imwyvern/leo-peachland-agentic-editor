import type {
  EditOp,
  GameAction,
  Page,
  PageElement,
  ValidationIssue,
  WorkDefinition,
  WorldBookEntry,
} from "./types";

function issue(
  code: string,
  message: string,
  recovery: string,
  path?: string,
): ValidationIssue {
  return { code, message, recovery, path };
}

export function checkElement(
  knownPageIds: string[],
  actions: GameAction[],
  element: PageElement,
  path: string,
): ValidationIssue | null {
  if (!element.id || !element.label) {
    return issue("ELEMENT_INVALID", "元素缺少 id 或标签。", "补上稳定 id 和创作者能看懂的标签。", path);
  }
  if ((element.kind === "button" || element.kind === "hotzone") && !element.actionId) {
    return issue(
      "ACTION_REQUIRED",
      `「${element.label}」是可操作元素，但没有绑定动作。`,
      "选择已有动作，或在同一提案里先 addAction。",
      path,
    );
  }
  if (element.actionId && !actions.some((action) => action.id === element.actionId)) {
    return issue(
      "ACTION_NOT_FOUND",
      `动作 ${element.actionId} 不存在。提案引用了作品里没有的动作，不能写入。`,
      "改绑已有动作（例如 place_snack），或在同一提案中先新增该动作，再引用它。当前版本保持不变。",
      path,
    );
  }
  if (element.kind === "nav" && !element.targetPageId) {
    return issue("NAV_TARGET_REQUIRED", `跳转「${element.label}」没有目标页面。`, "指定一个已存在的页面 id。", path);
  }
  if (element.targetPageId && !knownPageIds.includes(element.targetPageId)) {
    return issue(
      "PAGE_NOT_FOUND",
      `页面 ${element.targetPageId} 不存在，无法作为跳转目标。`,
      "先新增目标页面，或改到已有页面。",
      path,
    );
  }
  if ((element.kind === "hotzone" || element.kind === "prop") && !element.rect) {
    return issue(
      "RECT_REQUIRED",
      `「${element.label}」需要百分比布局坐标。`,
      "提供 rect（x、y、w、h，相对页面的百分比）。",
      path,
    );
  }
  return null;
}

function checkEntry(entry: WorldBookEntry, pageIds: string[], path: string): ValidationIssue | null {
  if (!entry.id || !entry.name || !entry.content.trim()) {
    return issue("WORLDBOOK_INVALID", "世界书条目需要 id、名称和非空正文。", "补全这三项后再保存。", path);
  }
  if (!entry.conditions.length) {
    return issue(
      "WORLDBOOK_CONDITION_REQUIRED",
      `「${entry.name}」没有使用条件，不能当成独立条目写入。`,
      "至少加一个关键词、状态或页面条件，避免每轮都塞进模型。",
      path,
    );
  }
  for (const condition of entry.conditions) {
    if (condition.type === "keyword" && (!condition.keywords.length || condition.keywords.some((word) => !word.trim()))) {
      return issue("WORLDBOOK_KEYWORD_EMPTY", "关键词条件是空的。", "写上玩家可能说出的词。", path);
    }
    if (condition.type === "flag" && !condition.flag.trim()) {
      return issue("WORLDBOOK_FLAG_EMPTY", "状态条件缺少 flag 名。", "写上会话状态里的标志，例如 snack_placed。", path);
    }
    if (condition.type === "page" && !pageIds.includes(condition.pageId)) {
      return issue("PAGE_NOT_FOUND", `世界书引用了不存在的页面 ${condition.pageId}。`, "改成已有页面。", path);
    }
  }
  return null;
}

export function assertDefinition(definition: WorkDefinition): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const pageIds = definition.pages.map((page) => page.id);
  if (new Set(pageIds).size !== pageIds.length) {
    issues.push(issue("DUPLICATE_ID", "页面 id 重复。", "每个页面使用不同 id。"));
  }
  const actionIds = definition.actions.map((action) => action.id);
  if (new Set(actionIds).size !== actionIds.length) {
    issues.push(issue("DUPLICATE_ID", "动作 id 重复。", "每个动作使用不同 id。"));
  }
  const bookIds = definition.worldBook.map((entry) => entry.id);
  if (new Set(bookIds).size !== bookIds.length) {
    issues.push(issue("DUPLICATE_ID", "世界书 id 重复。", "每条世界书使用不同 id。"));
  }
  if (!pageIds.includes(definition.opening.pageId)) {
    issues.push(
      issue("PAGE_NOT_FOUND", "开场指向的页面不存在。", "把 opening.pageId 改成已有页面，试玩才能开始。"),
    );
  }
  for (const page of definition.pages) {
    const elementIds = page.elements.map((element) => element.id);
    if (new Set(elementIds).size !== elementIds.length) {
      issues.push(issue("DUPLICATE_ID", `页面 ${page.id} 里有重复元素 id。`, "重命名重复元素。", page.id));
    }
    for (const element of page.elements) {
      const found = checkElement(pageIds, definition.actions, element, `${page.id}/${element.id}`);
      if (found) issues.push(found);
    }
  }
  for (const entry of definition.worldBook) {
    const found = checkEntry(entry, pageIds, entry.id);
    if (found) issues.push(found);
  }
  return issues;
}

export function validateOp(definition: WorkDefinition, op: EditOp, index: number): ValidationIssue | null {
  const path = `ops[${index}]`;
  const pageIds = definition.pages.map((page) => page.id);
  if (op.op === "addPage") {
    if (pageIds.includes(op.page.id)) {
      return issue("DUPLICATE_ID", `页面 ${op.page.id} 已经存在。`, "不要重复新增。可以直接调整已有页面。", path);
    }
    if (!op.page.title || (op.page.kind !== "dm" && op.page.kind !== "scene")) {
      return issue("PAGE_INVALID", "新页面缺少标题或类型。", "类型只能是 dm 或 scene。", path);
    }
    const known = pageIds.concat(op.page.id);
    const seen = new Set<string>();
    for (const element of op.page.elements) {
      if (seen.has(element.id)) {
        return issue("DUPLICATE_ID", `新页面里元素 ${element.id} 重复。`, "给每个元素单独的 id。", path);
      }
      seen.add(element.id);
      const found = checkElement(known, definition.actions, element, path);
      if (found) return found;
    }
    return null;
  }
  if (op.op === "addElement") {
    const page = definition.pages.find((item) => item.id === op.pageId);
    if (!page) return issue("PAGE_NOT_FOUND", `页面 ${op.pageId} 不存在。`, "先定位到已有页面。", path);
    if (page.elements.some((element) => element.id === op.element.id)) {
      return issue("DUPLICATE_ID", `元素 ${op.element.id} 已在该页面。`, "改用 updateElement。", path);
    }
    return checkElement(pageIds, definition.actions, op.element, path);
  }
  if (op.op === "updateElement") {
    const page = definition.pages.find((item) => item.id === op.pageId);
    const current = page?.elements.find((element) => element.id === op.elementId);
    if (!page || !current) {
      return issue(
        "ELEMENT_NOT_FOUND",
        `找不到要调整的元素 ${op.pageId}/${op.elementId}。`,
        "先在作品里定位元素。若客厅还没建，先新增客厅。",
        path,
      );
    }
    const merged: PageElement = { ...current };
    const { slot, ...rest } = op.patch;
    Object.assign(merged, rest);
    if (slot === null) delete merged.slot;
    else if (slot) merged.slot = slot;
    return checkElement(pageIds, definition.actions, merged, path);
  }
  if (op.op === "addAction") {
    if (!op.action.id || !op.action.name) {
      return issue("ACTION_INVALID", "动作缺少 id 或名称。", "补上稳定 id，方便之后的元素复用。", path);
    }
    if (definition.actions.some((action) => action.id === op.action.id)) {
      return issue("DUPLICATE_ID", `动作 ${op.action.id} 已存在。`, "复用它，不要新建同名动作。", path);
    }
    if (!op.action.effects.length) {
      return issue("ACTION_EMPTY", `动作「${op.action.name}」没有任何效果。`, "至少写一个 setFlag 或 appendEvent。", path);
    }
    return null;
  }
  if (op.op === "addWorldBook") {
    if (definition.worldBook.some((entry) => entry.id === op.entry.id)) {
      return issue("DUPLICATE_ID", `世界书 ${op.entry.id} 已存在。`, "用更新，或在面板里直接改这条。", path);
    }
    return checkEntry(op.entry, pageIds, path);
  }
  if (op.op === "updateWorldBook") {
    const current = definition.worldBook.find((entry) => entry.id === op.entryId);
    if (!current) {
      return issue("WORLDBOOK_NOT_FOUND", `世界书 ${op.entryId} 不存在。`, "改为新增，或检查 id。", path);
    }
    return checkEntry({ ...current, ...op.patch, conditions: op.patch.conditions ?? current.conditions }, pageIds, path);
  }
  return issue("UNKNOWN_OP", "不支持的修改操作。", "只使用新增页面、元素、动作、世界书，或更新元素与世界书。", path);
}

export function validateOps(definition: WorkDefinition, ops: EditOp[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  let cursor = definition;
  for (let index = 0; index < ops.length; index += 1) {
    const op = ops[index];
    const found = validateOp(cursor, op, index);
    if (found) {
      issues.push(found);
      break;
    }
    const applied = applyOpUnchecked(cursor, op);
    cursor = applied;
  }
  return issues;
}

export function applyOpUnchecked(definition: WorkDefinition, op: EditOp): WorkDefinition {
  const next = structuredClone(definition);
  if (op.op === "addPage") {
    next.pages.push(structuredClone(op.page));
    return next;
  }
  if (op.op === "addElement") {
    next.pages.find((page) => page.id === op.pageId)?.elements.push(structuredClone(op.element));
    return next;
  }
  if (op.op === "updateElement") {
    const element = next.pages
      .find((page) => page.id === op.pageId)
      ?.elements.find((item) => item.id === op.elementId);
    if (!element) return next;
    const patch = { ...op.patch };
    if (patch.slot === null) delete element.slot;
    else if (patch.slot !== undefined) element.slot = patch.slot;
    delete patch.slot;
    Object.assign(element, patch);
    return next;
  }
  if (op.op === "addAction") {
    next.actions.push(structuredClone(op.action));
    return next;
  }
  if (op.op === "addWorldBook") {
    next.worldBook.push(structuredClone(op.entry));
    return next;
  }
  if (op.op === "updateWorldBook") {
    const entry = next.worldBook.find((item) => item.id === op.entryId);
    if (entry) Object.assign(entry, structuredClone(op.patch));
  }
  return next;
}

export function applyOps(
  definition: WorkDefinition,
  ops: EditOp[],
): { ok: true; definition: WorkDefinition } | { ok: false; issues: ValidationIssue[] } {
  const issues = validateOps(definition, ops);
  if (issues.length) return { ok: false, issues };
  let cursor = definition;
  for (const op of ops) cursor = applyOpUnchecked(cursor, op);
  const graph = assertDefinition(cursor);
  if (graph.length) return { ok: false, issues: graph };
  return { ok: true, definition: cursor };
}
