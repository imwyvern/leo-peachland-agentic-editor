import assert from "node:assert/strict";
import test from "node:test";
import { assessApply } from "../lib/agent";
import { buildModelContext, scriptedReply } from "../lib/context";
import { planInstruction } from "../lib/plans";
import { LIVING_ROOM_ID, PRESETS, RITUAL_ENTRY_ID, SNACK_ACTION_ID, SNACK_ELEMENT_ID } from "../lib/presets";
import { freshState, navigate, performAction } from "../lib/runtime";
import { seedStore } from "../lib/seed";
import { applyOps } from "../lib/validate";

test("种子版本按演示顺序长出来", () => {
  const store = seedStore();
  const labels = store.project.versions.map((version) => version.label);
  assert.deepEqual(labels, ["初始版", "界面修改版", "局部调整版", "最终版"]);
  assert.equal(store.project.headVersionId, "ver-4");
  const [v1, v2, v3, v4] = store.project.versions;
  assert.equal(v1.definition.pages.some((page) => page.id === LIVING_ROOM_ID), false);
  assert.equal(v1.definition.worldBook.length, 0);
  const button = v2.definition.pages
    .find((page) => page.id === LIVING_ROOM_ID)
    ?.elements.find((element) => element.id === SNACK_ELEMENT_ID);
  assert.equal(button?.kind, "button");
  assert.equal(button?.slot, "dock");
  assert.equal(button?.actionId, SNACK_ACTION_ID);
  assert.equal(
    v2.definition.pages.find((page) => page.id === "dm")?.elements.some((element) => element.label === "去客厅"),
    true,
  );
  const hotzone = v3.definition.pages
    .find((page) => page.id === LIVING_ROOM_ID)
    ?.elements.find((element) => element.id === SNACK_ELEMENT_ID);
  assert.equal(hotzone?.kind, "hotzone");
  assert.equal(hotzone?.slot, undefined);
  assert.equal(hotzone?.actionId, SNACK_ACTION_ID);
  assert.equal(v3.definition.actions.filter((action) => action.id === SNACK_ACTION_ID).length, 1);
  assert.equal(v4.definition.worldBook[0]?.id, RITUAL_ENTRY_ID);
  assert.equal(v4.definition.actions.length, v2.definition.actions.length);
});

test("局部调整复用动作，不改效果", () => {
  const v2 = seedStore().project.versions[1].definition;
  const before = v2.actions.find((action) => action.id === SNACK_ACTION_ID);
  const plan = planInstruction(v2, PRESETS.hotzone);
  assert.equal(plan.status, "pending");
  const applied = applyOps(v2, plan.ops);
  assert.equal(applied.ok, true);
  if (!applied.ok) return;
  const after = applied.definition.actions.find((action) => action.id === SNACK_ACTION_ID);
  assert.deepEqual(after, before);
  assert.equal(applied.definition.actions.length, v2.actions.length);
});

test("引用不存在的动作会被拒绝，作品定义不变", () => {
  const v4 = seedStore().project.versions[3].definition;
  const snapshot = JSON.stringify(v4);
  const plan = planInstruction(v4, PRESETS.missingAction);
  assert.equal(plan.status, "failed");
  assert.equal(plan.validation[0]?.code, "ACTION_NOT_FOUND");
  const applied = applyOps(v4, plan.ops);
  assert.equal(applied.ok, false);
  assert.equal(JSON.stringify(v4), snapshot);
});

test("草稿修订号不一致时拒绝写入", () => {
  const store = seedStore();
  const head = store.project.versions[3];
  const plan = planInstruction(head.definition, PRESETS.probe);
  assert.equal(plan.status, "pending");
  const result = assessApply({
    status: "pending",
    proposalRevision: 4,
    currentRevision: 5,
    definition: head.definition,
    ops: plan.ops,
    headLabel: "最终版 v4",
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.failure.code, "STALE_DRAFT");
  assert.match(result.failure.recovery, /最终版/);
});

test("客厅动作写进会话，回到私信还能看见", () => {
  const v3 = seedStore().project.versions[2].definition;
  let state = freshState(v3);
  assert.equal(state.currentPageId, "dm");
  const toRoom = navigate(v3, state, LIVING_ROOM_ID);
  assert.equal(toRoom.error, undefined);
  state = toRoom.state;
  const placed = performAction(v3, state, SNACK_ACTION_ID);
  assert.equal(placed.error, undefined);
  state = placed.state;
  assert.equal(state.flags.snack_placed, true);
  assert.match(state.history.at(-1)?.text ?? "", /夜宵/);
  const back = navigate(v3, state, "dm");
  state = back.state;
  assert.equal(state.currentPageId, "dm");
  assert.match(state.history.map((message) => message.text).join("\n"), /直播桌上/);
  const again = performAction(v3, { ...state, currentPageId: LIVING_ROOM_ID }, SNACK_ACTION_ID);
  assert.match(again.notice ?? "", /已经做过/);
});

test("世界书只看这一句，命中才进入系统提示", () => {
  const v4 = seedStore().project.versions[3].definition;
  const state = freshState(v4);
  state.history.push({ id: "old", role: "player", text: "夜宵" });
  state.flags.snack_placed = true;
  const miss = buildModelContext(v4, state, "今天直播顺利吗");
  const missEntry = miss.worldBook.evaluated.find((entry) => entry.id === RITUAL_ENTRY_ID);
  assert.equal(missEntry?.hit, false);
  assert.match(missEntry?.reason ?? "", /关键词未出现/);
  assert.equal(miss.messages[0].content.includes("先嘴硬"), false);
  assert.match(miss.messages[0].content, /snack_placed: true/);

  const hit = buildModelContext(v4, state, "夜宵还热着，你吃不吃");
  const hitEntry = hit.worldBook.evaluated.find((entry) => entry.id === RITUAL_ENTRY_ID);
  assert.equal(hitEntry?.hit, true);
  assert.match(hitEntry?.reason ?? "", /夜宵/);
  assert.match(hit.messages[0].content, /下播后的夜宵仪式/);
  assert.match(hit.messages[0].content, /先嘴硬/);
  assert.equal(scriptedReply(hit, "夜宵还热着，你吃不吃"), "……你又乱放。桌上那个，热的吗。");
  assert.equal(scriptedReply(miss, "今天直播顺利吗"), "今天还行，没卡。你不用每天问这个。");
  assert.equal(scriptedReply(miss, "在吗"), "嗯。我下播了。桌上的东西我等下自己看，你别站在门口。");
});
