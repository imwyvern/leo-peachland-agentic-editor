const base = process.env.BASE_URL || "http://127.0.0.1:3000";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function post(path, body) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  return { status: response.status, data };
}

async function main() {
  await post("/api/project", { action: "reset" });
  const health = await fetch(`${base}/api/health`).then((response) => response.json());
  assert(health.ok && health.headVersionId === "ver-4", "交付头版本应该是最终版");
  assert(health.versions.length === 4, "应该有四个交付版本");

  const missing = await post("/api/agent", {
    action: "propose",
    source: "scripted",
    baseVersionId: "ver-4",
    instruction: "把冰箱元素绑定到动作 open_fridge。",
  });
  assert(missing.data.proposal.status === "failed", "不存在的动作应在提案阶段失败");
  assert(missing.data.proposal.failure.code === "ACTION_NOT_FOUND", "失败码应为 ACTION_NOT_FOUND");

  const room = await post("/api/agent", {
    action: "propose",
    source: "scripted",
    baseVersionId: "ver-1",
    instruction: "增加一个可交互的客厅，以及从私信进入客厅的入口。",
  });
  assert(room.data.proposal.status === "pending", "从初始版应能提出客厅修改");
  const applied = await post("/api/agent", { action: "apply", proposalId: room.data.proposal.id });
  assert(applied.data.ok, "客厅提案应能写入新版本");
  assert(applied.data.version.parentId === "ver-1", "新版本的父版本应是初始版");

  await post("/api/project", { action: "reset" });
  const probe = await post("/api/agent", {
    action: "propose",
    source: "scripted",
    baseVersionId: "ver-4",
    instruction: "新增一条演练用世界书「直播作息」，只有说出演练口令才注入。",
  });
  assert(probe.data.proposal.status === "pending", "演练提案本身应能通过校验");
  await post("/api/project", { action: "touch" });
  const stale = await post("/api/agent", { action: "apply", proposalId: probe.data.proposal.id });
  assert(stale.data.ok === false && stale.data.failure.code === "STALE_DRAFT", "修订号变化后应拒绝写入");
  const after = await fetch(`${base}/api/health`).then((response) => response.json());
  assert(after.versions.length === 4 && after.headVersionId === "ver-4", "失败后仍应停在交付最终版");

  const started = await post("/api/play", { action: "start", versionId: "ver-4" });
  const sessionId = started.data.session.id;
  const blocked = await post("/api/play", { action: "go", sessionId, pageId: "living-room" });
  assert(!blocked.data.error, `最终版应从私信进入客厅：${blocked.data.error || ""}`);
  const placed = await post("/api/play", { action: "act", sessionId, actionId: "place_snack" });
  assert(placed.data.session.flags.snack_placed === true, "放下夜宵应写下标志");
  await post("/api/play", { action: "go", sessionId, pageId: "dm" });
  const hit = await post("/api/play", { action: "say", sessionId, text: "夜宵还热着，你吃不吃" });
  const ritual = hit.data.turn.context.worldBook.evaluated.find((entry) => entry.id === "wb-snack-ritual");
  assert(ritual.hit, "食物关键词应命中世界书");
  assert(hit.data.turn.context.messages[0].content.includes("先嘴硬"), "命中后正文应在系统提示里");
  assert(hit.data.turn.reply.includes("你又乱放"), "命中且已放夜宵时，确定性对白应走到仪式句");
  assert(hit.data.session.history.some((message) => message.text.includes("直播桌上")), "回到私信后应仍看得到客厅动作");

  const miss = await post("/api/play", { action: "say", sessionId, text: "今天直播顺利吗" });
  const missed = miss.data.turn.context.worldBook.evaluated.find((entry) => entry.id === "wb-snack-ritual");
  assert(!missed.hit, "未出现关键词时不应命中");
  assert(!miss.data.turn.context.messages[0].content.includes("先嘴硬"), "未命中的正文不应进入系统提示");

  const initial = await post("/api/play", { action: "start", versionId: "ver-1" });
  const noRoom = await post("/api/play", {
    action: "go",
    sessionId: initial.data.session.id,
    pageId: "living-room",
  });
  assert(noRoom.data.error, "初始版不应能进入客厅");

  await post("/api/project", { action: "reset" });
  console.log("walkthrough ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
