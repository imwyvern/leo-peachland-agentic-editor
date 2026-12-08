"use client";

import { useEffect, useState } from "react";
import type { Project } from "@/lib/types";

export default function HomeApp() {
  const [project, setProject] = useState<Project | null>(null);
  useEffect(() => {
    fetch("/api/project")
      .then((response) => response.json())
      .then((data: { project: Project }) => setProject(data.project))
      .catch(() => setProject(null));
  }, []);

  return (
    <main className="home">
      <div className="home-inner">
        <p className="eyebrow">夜谈 · 互动作品台</p>
        <h1>我的合租室友是主播</h1>
        <p className="lede">
          创作者从一份私信开场开始，让 AI 助手提案改界面、再改世界书，自己决定是否写入。试玩运行时只读取某一个版本，会话和状态另外存放。没有模型钥匙也能走完演示。
        </p>
        <div className="home-actions">
          <a className="btn btn-primary" href="/editor">
            打开编辑器
          </a>
          <a className="btn" href="/play?v=ver-4">
            试玩最终版
          </a>
          <a className="btn btn-ghost" href="/play?v=ver-1">
            试玩初始版
          </a>
          <a className="btn btn-ghost" href="/play?v=ver-2">
            试玩界面修改版
          </a>
          <a className="btn btn-ghost" href="/play?v=ver-3">
            试玩局部调整版
          </a>
        </div>
        <div className="home-grid">
          <section className="panel">
            <h2>交付版本</h2>
            <p>同一部作品的四次快照都还能玩。编辑器默认打开最终版，页面和世界书可以继续改，保存会再长出一个版本。</p>
            <ul className="timeline">
              {(project?.versions ?? []).map((version) => (
                <li key={version.id}>
                  <a href={`/play?v=${version.id}`}>
                    <strong>
                      v{version.number} {version.label}
                    </strong>
                    <span>{version.summary}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
          <section className="panel">
            <h2>验收时看这三处</h2>
            <ol>
              <li>编辑器右侧用演示指令提案。应用前能看到定位和操作；不存在的动作会被拒绝。</li>
              <li>最终版手机宽度里：私信进客厅，点桌面上的「放下夜宵」，回到私信能看见结果。</li>
              <li>分别发送「夜宵还热着，你吃不吃」和「今天直播顺利吗」，在右侧核对世界书有没有进入当轮上下文。</li>
            </ol>
            <p className="kicker">运行、模型配置和架构说明在仓库的 README 与 ARCHITECTURE.md。</p>
          </section>
        </div>
      </div>
    </main>
  );
}
