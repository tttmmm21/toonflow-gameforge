import { GameFlowData } from "@/game/gameFlow";

export interface PlayableGameChoice {
  id: string;
  text: string;
  target: string;
  effectText?: string;
  conditionText?: string;
}

export interface PlayableGameNode {
  id: string;
  title: string;
  storyText: string;
  videoUrl?: string;
  isEnding: boolean;
  choices: PlayableGameChoice[];
}

export interface PlayableGameData {
  title: string;
  entryNodeId: string | null;
  nodes: Record<string, PlayableGameNode>;
}

export function buildPlayableGameData(flow: GameFlowData): PlayableGameData {
  const entryNodeId = flow.entryNodeId ?? flow.gameNodes[0]?.id ?? null;
  const nodes = Object.fromEntries(
    flow.gameNodes.map((node) => [
      node.id,
      {
        id: node.id,
        title: node.title,
        storyText: node.storyText,
        videoUrl: node.videoUrl,
        isEnding: node.isEnding === true,
        choices: flow.gameEdges
          .filter((edge) => edge.source === node.id)
          .map((edge) => ({
            id: edge.id,
            text: edge.choiceText,
            target: edge.target,
            effectText: edge.effectText,
            conditionText: edge.conditionText,
          })),
      },
    ]),
  );

  return {
    title: flow.gameDesign.trim() || "互动剧情游戏",
    entryNodeId,
    nodes,
  };
}

export function renderPlayableGameHtml(dataFileName: string): string {
  const dataFileNameLiteral = JSON.stringify(dataFileName);

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>互动剧情游戏</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #111315;
      --panel: #1b2026;
      --line: #343b45;
      --text: #f3f6f9;
      --muted: #a7b0bb;
      --accent: #64d2ff;
      --accent-2: #ffd166;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      font-family: Inter, "Microsoft YaHei", system-ui, sans-serif;
      background: radial-gradient(circle at 20% 15%, #26313a 0, transparent 32%), var(--bg);
      color: var(--text);
      display: grid;
      place-items: center;
      padding: 24px;
    }
    main {
      width: min(1080px, 100%);
      display: grid;
      grid-template-columns: minmax(0, 1.35fr) minmax(280px, 0.65fr);
      gap: 18px;
      align-items: stretch;
    }
    .stage, .panel {
      background: color-mix(in srgb, var(--panel) 94%, black);
      border: 1px solid var(--line);
      border-radius: 8px;
      overflow: hidden;
      box-shadow: 0 18px 50px rgb(0 0 0 / 28%);
    }
    .stage {
      min-height: 420px;
      display: grid;
      grid-template-rows: minmax(260px, 1fr) auto;
    }
    video {
      width: 100%;
      height: 100%;
      min-height: 260px;
      display: block;
      background: #050607;
      object-fit: contain;
    }
    .story {
      padding: 18px 20px 20px;
      border-top: 1px solid var(--line);
    }
    h1 {
      font-size: 22px;
      line-height: 1.25;
      margin: 0 0 10px;
      letter-spacing: 0;
    }
    p {
      margin: 0;
      color: var(--muted);
      line-height: 1.72;
      white-space: pre-wrap;
    }
    .panel {
      padding: 18px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .label {
      color: var(--accent-2);
      font-size: 13px;
      font-weight: 700;
    }
    #choices {
      display: grid;
      gap: 10px;
    }
    button {
      width: 100%;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: #222a32;
      color: var(--text);
      padding: 12px 14px;
      text-align: left;
      font-size: 15px;
      line-height: 1.45;
      cursor: pointer;
    }
    button:hover {
      border-color: var(--accent);
      background: #273542;
    }
    .empty {
      color: var(--muted);
      border: 1px dashed var(--line);
      border-radius: 8px;
      padding: 14px;
      line-height: 1.6;
    }
    @media (max-width: 760px) {
      body { padding: 14px; }
      main { grid-template-columns: 1fr; }
      .stage { min-height: 360px; }
    }
  </style>
</head>
<body>
  <main>
    <section class="stage">
      <video id="video" controls playsinline></video>
      <div class="story">
        <h1 id="title">加载中</h1>
        <p id="story"></p>
      </div>
    </section>
    <aside class="panel">
      <div class="label">玩家选项</div>
      <div id="choices" class="choices"></div>
    </aside>
  </main>
  <script>
    const state = { data: null, currentNodeId: null };
    const titleEl = document.getElementById("title");
    const storyEl = document.getElementById("story");
    const videoEl = document.getElementById("video");
    const choicesEl = document.getElementById("choices");

    function renderNode(nodeId) {
      const node = state.data.nodes[nodeId];
      if (!node) {
        titleEl.textContent = "节点不存在";
        storyEl.textContent = "导出的游戏数据不完整，请回到工作台检查节点连接。";
        choicesEl.innerHTML = "";
        return;
      }

      state.currentNodeId = nodeId;
      titleEl.textContent = node.title;
      storyEl.textContent = node.storyText;
      videoEl.src = node.videoUrl || "";
      choicesEl.innerHTML = "";

      if (!node.choices.length) {
        const empty = document.createElement("div");
        empty.className = "empty";
        empty.textContent = node.isEnding ? "已到达结局。" : "当前节点没有玩家选项。";
        choicesEl.appendChild(empty);
        return;
      }

      for (const choice of node.choices) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = choice.text;
        button.addEventListener("click", () => renderNode(choice.target));
        choicesEl.appendChild(button);
      }
    }

    fetch(${dataFileNameLiteral})
      .then((res) => {
        if (!res.ok) throw new Error("无法读取游戏数据");
        return res.json();
      })
      .then((data) => {
        state.data = data;
        document.title = data.title || "互动剧情游戏";
        renderNode(data.entryNodeId);
      })
      .catch((err) => {
        titleEl.textContent = "加载失败";
        storyEl.textContent = err.message || "游戏数据加载失败";
      });
  </script>
</body>
</html>`;
}
