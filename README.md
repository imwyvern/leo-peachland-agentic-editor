# 夜谈 ·《我的合租室友是主播》

一条能跑起来的创作链路：编辑器保存作品版本，AI 助手根据指令定位并提案，创作者决定是否写入，试玩运行时按指定版本渲染私信和客厅，并组出当轮真正送给模型的上下文。

玩家从和室友主播林晚星的私信开始。交付数据里已经有四个可玩版本，最终版同时包含客厅热区和世界书。

## 启动

需要 Node.js 20 或更新版本。

```bash
npm install
npm test
npm run dev
```

浏览器打开 [http://localhost:3000](http://localhost:3000)。

生产模式：

```bash
npm run build
npm start
```

本机试玩产生的版本和会话写在 `data/runtime.json`（已忽略，不会进仓库）。编辑器里的「恢复交付版本」会回到下面这四个快照。

| 版本 | 内容 | 试玩 |
| --- | --- | --- |
| v1 初始版 | 只有私信 | [/play?v=ver-1](http://localhost:3000/play?v=ver-1) |
| v2 界面修改版 | 私信可进客厅，「放下夜宵」是底部按钮 | [/play?v=ver-2](http://localhost:3000/play?v=ver-2) |
| v3 局部调整版 | 同一动作改到桌面热区 | [/play?v=ver-3](http://localhost:3000/play?v=ver-3) |
| v4 最终版 | 热区还在，并加上带条件的世界书 | [/play?v=ver-4](http://localhost:3000/play?v=ver-4) |

## 模型配置

复制环境文件后再填钥匙。仓库里没有密钥。

```bash
cp .env.example .env.local
```

```
OPENAI_API_KEY=
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4o-mini
```

`OPENAI_BASE_URL` 可以换成任何兼容 Chat Completions 的地址。

- 没配钥匙：试玩使用确定性对白。对白会随「世界书是否注入」和「夜宵有没有放下」变化。右侧面板仍展示当轮组装好的完整上下文。
- 配了钥匙：同一份上下文发给模型。调用失败时退回确定性对白，并在面板里写明原因。
- 编辑器里的五条演示指令默认走确定性提案器，避免演示被模型发挥带偏。切到「真实模型」后，自由指令会先经同一套校验，不过才允许应用。

改完 `.env.local` 要重启进程。

## 验证

```bash
npm test
npm run dev
```

另开一个终端，服务起来之后：

```bash
node scripts/walkthrough.mjs
curl -s http://127.0.0.1:3000/api/health
```

`walkthrough.mjs` 会重置本地数据，检查失败提案、草稿冲突、私信→客厅→回私信，以及世界书命中和未命中，最后再重置回交付版本。本机有 Chrome 时，还可以 `node scripts/capture.mjs` 重拍 `docs/evidence/` 里的截图，结束时同样会重置。

手工点选：

1. 打开最终版试玩。宽度收成手机，或直接看页面里 390 宽的手机框。
2. 私信右上角「去客厅」。点桌面上的「放下夜宵」，再「回到私信」。线程里出现场景记录。
3. 发送「夜宵还热着，你吃不吃」。上下文里「下播后的夜宵仪式」标成已进入，系统提示含条目正文。
4. 发送「今天直播顺利吗」。同一条目标成未进入，系统提示里没有那套仪式。更早那句里的「夜宵」不会让这一轮继续命中。
5. 打开编辑器。左侧能看到四个版本。点「世界书」可改关键词和正文，保存会生成新版本，旧版本仍可试玩。
6. 右侧已填好「绑定不存在的动作」。点「提出修改」，看到 `open_fridge` 被拒绝，版本数不变。
7. 点「演练：一条能通过校验的提案」，再点「模拟草稿变化」，然后「应用」。提示草稿已变化，头版本仍是最终版。

界面修改版用来看按钮形态：[/play?v=ver-2](http://localhost:3000/play?v=ver-2)。要在编辑器里重放成功路径，选中 v1 再点「加客厅和私信入口」，看完提案后应用；然后在新版本上把夜宵移到热区。

## 文档

- [ARCHITECTURE.md](ARCHITECTURE.md)：数据边界、一次修改如何进入试玩、两个取舍、怎样加一个新场景。
- [docs/PLAYTEST.md](docs/PLAYTEST.md)：两项修改、局部调整、一次失败恢复，以及试玩结果。截图在 `docs/evidence/`。

## 目录

```
app/                页面与 API
components/         编辑器、试玩、私信和客厅渲染
lib/                作品模型、提案校验、上下文、种子版本
scripts/walkthrough.mjs
tests/pipeline.test.ts
```

作品定义、会话历史、游玩状态不写在同一个对象里。定义按版本冻结；试玩只拿着 `versionId`。
