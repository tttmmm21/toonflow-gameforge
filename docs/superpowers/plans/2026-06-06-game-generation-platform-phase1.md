# Game Generation Platform Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the first stable game-generation foundation: validated game graph data, game workspace APIs, Agent-facing game tools, video-CG bridge points, and playable web export.

**Architecture:** Keep the existing advanced Agent and video-generation architecture intact. Add a game-domain layer that stores `GameFlowData` in the existing agent workspace table under `key = "gameProductionAgent"`, exposes game-named APIs, and uses adapters to call existing video-CG records without exposing storyboard names to new business code.

**Tech Stack:** TypeScript, Express, Zod, Knex/SQLite through existing `u.db`, Node filesystem APIs, existing AI/video utilities.

---

## File Structure

- Create `src/game/gameFlow.ts`: owns `GameFlowData` types, Zod schemas, defaults, and graph validation.
- Create `src/game/gameExport.ts`: builds playable HTML and serializable game data.
- Create `src/routes/game/getGameFlowData.ts`: reads game workspace data.
- Create `src/routes/game/saveGameFlowData.ts`: validates and saves game workspace data.
- Create `src/routes/game/exportPlayableGame.ts`: writes playable HTML and JSON under `data/exports/game`.
- Create `src/routes/game/generateNodeVideoCg.ts`: maps a game node to existing video generation records without changing the video engine.
- Create `src/agents/gameProductionAgent/tools.ts`: Agent-facing game tools that wrap game schemas and avoid short-drama naming.
- Modify `src/socket/index.ts`: register `gameProductionAgent` only after the game agent shell exists.
- Create `src/socket/routes/gameProductionAgent.ts`: game socket route that reuses the production agent decision shell later, without deleting the original.
- Create `data/game-workbench/index.html`: lightweight standalone game graph/workbench entry, separate from the packed main frontend.
- Add tests under `tests/game/*.test.ts`.
- Modify `package.json`: add `test:game` script using `tsx`.

## Task 1: Game Flow Schema And Graph Validation

**Files:**
- Create: `src/game/gameFlow.ts`
- Create: `tests/game/gameFlow.test.ts`
- Modify: `package.json`

- [ ] **Step 1: Write failing schema tests**

Create `tests/game/gameFlow.test.ts`:

```ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createDefaultGameFlowData, gameFlowDataSchema, validateGameGraph } from "../../src/game/gameFlow";

describe("gameFlowDataSchema", () => {
  it("creates an empty valid game flow", () => {
    const flow = createDefaultGameFlowData();
    assert.equal(flow.gameDesign, "");
    assert.deepEqual(flow.gameNodes, []);
    assert.deepEqual(flow.gameEdges, []);
    assert.equal(flow.entryNodeId, null);
    assert.doesNotThrow(() => gameFlowDataSchema.parse(flow));
  });

  it("rejects a node without story text", () => {
    const result = gameFlowDataSchema.safeParse({
      gameDesign: "",
      nodeGraphPlan: "",
      assets: [],
      entryNodeId: "start",
      gameNodes: [
        {
          id: "start",
          title: "开始",
          storyText: "",
          cgDesc: "主角醒来",
          cgPrompt: "cinematic opening",
          state: "未生成",
        },
      ],
      gameEdges: [],
    });
    assert.equal(result.success, false);
  });
});

describe("validateGameGraph", () => {
  it("accepts connected choice edges", () => {
    const issues = validateGameGraph({
      ...createDefaultGameFlowData(),
      entryNodeId: "start",
      gameNodes: [
        { id: "start", title: "开始", storyText: "醒来", cgDesc: "醒来", cgPrompt: "wake up", state: "未生成" },
        { id: "end", title: "结局", storyText: "结束", cgDesc: "落幕", cgPrompt: "ending", state: "未生成", isEnding: true },
      ],
      gameEdges: [{ id: "edge-1", source: "start", target: "end", choiceText: "继续" }],
    });
    assert.deepEqual(issues, []);
  });

  it("reports missing edge targets and empty choice text", () => {
    const issues = validateGameGraph({
      ...createDefaultGameFlowData(),
      entryNodeId: "start",
      gameNodes: [{ id: "start", title: "开始", storyText: "醒来", cgDesc: "醒来", cgPrompt: "wake up", state: "未生成" }],
      gameEdges: [{ id: "edge-1", source: "start", target: "missing", choiceText: "" }],
    });
    assert.equal(issues.some((issue) => issue.code === "EDGE_TARGET_MISSING"), true);
    assert.equal(issues.some((issue) => issue.code === "EDGE_CHOICE_EMPTY"), true);
  });
});
```

- [ ] **Step 2: Add test script**

Modify `package.json` scripts:

```json
"test:game": "tsx --test tests/game/*.test.ts"
```

- [ ] **Step 3: Run tests and verify RED**

Run: `node_modules\\.bin\\tsx --test tests/game/*.test.ts`

Expected: FAIL with module not found for `src/game/gameFlow`.

- [ ] **Step 4: Implement game flow schema**

Create `src/game/gameFlow.ts` with:

```ts
import { z } from "zod";

export const gameNodeStateSchema = z.enum(["未生成", "生成中", "已完成", "生成失败"]);

export const gameAssetSchema = z.object({
  id: z.number(),
  name: z.string().min(1),
  type: z.enum(["role", "tool", "scene", "clip", "audio"]).or(z.string().min(1)),
  prompt: z.string().default(""),
  desc: z.string().default(""),
  src: z.string().optional(),
});

export const gameNodeSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  storyText: z.string().min(1),
  cgDesc: z.string().min(1),
  cgPrompt: z.string().min(1),
  videoUrl: z.string().optional(),
  videoId: z.number().optional(),
  trackId: z.number().optional(),
  state: gameNodeStateSchema.default("未生成"),
  reason: z.string().optional(),
  position: z.object({ x: z.number(), y: z.number() }).optional(),
  chapter: z.string().optional(),
  isEnding: z.boolean().optional(),
});

export const gameEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  choiceText: z.string(),
  effectText: z.string().optional(),
  conditionText: z.string().optional(),
});

export const gameFlowDataSchema = z.object({
  gameDesign: z.string().default(""),
  nodeGraphPlan: z.string().default(""),
  assets: z.array(gameAssetSchema).default([]),
  gameNodes: z.array(gameNodeSchema).default([]),
  gameEdges: z.array(gameEdgeSchema).default([]),
  entryNodeId: z.string().nullable().default(null),
  exportInfo: z
    .object({
      htmlPath: z.string().optional(),
      dataPath: z.string().optional(),
      exportedAt: z.number().optional(),
    })
    .optional(),
});

export type GameFlowData = z.infer<typeof gameFlowDataSchema>;
export type GameNode = z.infer<typeof gameNodeSchema>;
export type GameEdge = z.infer<typeof gameEdgeSchema>;

export type GameGraphIssueCode =
  | "ENTRY_NODE_MISSING"
  | "DUPLICATE_NODE_ID"
  | "EDGE_SOURCE_MISSING"
  | "EDGE_TARGET_MISSING"
  | "EDGE_CHOICE_EMPTY";

export interface GameGraphIssue {
  code: GameGraphIssueCode;
  message: string;
  edgeId?: string;
  nodeId?: string;
}

export function createDefaultGameFlowData(seed?: Partial<GameFlowData>): GameFlowData {
  return gameFlowDataSchema.parse({
    gameDesign: "",
    nodeGraphPlan: "",
    assets: [],
    gameNodes: [],
    gameEdges: [],
    entryNodeId: null,
    ...seed,
  });
}

export function parseGameFlowData(raw: unknown): GameFlowData {
  return gameFlowDataSchema.parse(raw ?? createDefaultGameFlowData());
}

export function validateGameGraph(flow: GameFlowData): GameGraphIssue[] {
  const issues: GameGraphIssue[] = [];
  const nodeIds = new Set<string>();
  const duplicateIds = new Set<string>();

  for (const node of flow.gameNodes) {
    if (nodeIds.has(node.id)) duplicateIds.add(node.id);
    nodeIds.add(node.id);
  }

  for (const nodeId of duplicateIds) {
    issues.push({ code: "DUPLICATE_NODE_ID", nodeId, message: `游戏节点 ID 重复：${nodeId}` });
  }

  if (flow.entryNodeId && !nodeIds.has(flow.entryNodeId)) {
    issues.push({ code: "ENTRY_NODE_MISSING", nodeId: flow.entryNodeId, message: `起始节点不存在：${flow.entryNodeId}` });
  }

  for (const edge of flow.gameEdges) {
    if (!nodeIds.has(edge.source)) {
      issues.push({ code: "EDGE_SOURCE_MISSING", edgeId: edge.id, nodeId: edge.source, message: `选项起点不存在：${edge.source}` });
    }
    if (!nodeIds.has(edge.target)) {
      issues.push({ code: "EDGE_TARGET_MISSING", edgeId: edge.id, nodeId: edge.target, message: `选项目标不存在：${edge.target}` });
    }
    if (!edge.choiceText.trim()) {
      issues.push({ code: "EDGE_CHOICE_EMPTY", edgeId: edge.id, message: `选项文案不能为空：${edge.id}` });
    }
  }

  return issues;
}
```

- [ ] **Step 5: Run tests and verify GREEN**

Run: `node_modules\\.bin\\tsx --test tests/game/*.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add package.json src/game/gameFlow.ts tests/game/gameFlow.test.ts
git commit -m "feat: add game flow schema"
```

## Task 2: Game Workspace APIs

**Files:**
- Create: `src/routes/game/getGameFlowData.ts`
- Create: `src/routes/game/saveGameFlowData.ts`
- Modify: `src/game/gameFlow.ts`

- [ ] **Step 1: Write route behavior tests for pure helpers**

Extend `tests/game/gameFlow.test.ts`:

```ts
import { buildGameWorkspaceKey } from "../../src/game/gameFlow";

it("uses a game-specific workspace key", () => {
  assert.equal(buildGameWorkspaceKey(), "gameProductionAgent");
});
```

- [ ] **Step 2: Run tests and verify RED**

Run: `node_modules\\.bin\\tsx --test tests/game/*.test.ts`

Expected: FAIL because `buildGameWorkspaceKey` is missing.

- [ ] **Step 3: Implement workspace key helper**

Add to `src/game/gameFlow.ts`:

```ts
export function buildGameWorkspaceKey(): string {
  return "gameProductionAgent";
}
```

- [ ] **Step 4: Create get/save routes**

Create `src/routes/game/getGameFlowData.ts` and `src/routes/game/saveGameFlowData.ts`.

`getGameFlowData.ts` reads `o_agentWorkData` by `projectId`, optional `gameId`, and `key = buildGameWorkspaceKey()`.

`saveGameFlowData.ts` validates `data` with `parseGameFlowData`, rejects graph issues with HTTP 400 unless `allowGraphIssues` is true, then inserts/updates `o_agentWorkData`.

- [ ] **Step 5: Run tests and type check**

Run:

```bash
node_modules\\.bin\\tsx --test tests/game/*.test.ts
node_modules\\.bin\\tsc --noEmit
```

Expected: tests PASS; type check exits 0.

- [ ] **Step 6: Commit**

```bash
git add src/game/gameFlow.ts src/routes/game/getGameFlowData.ts src/routes/game/saveGameFlowData.ts tests/game/gameFlow.test.ts
git commit -m "feat: add game workspace APIs"
```

## Task 3: Playable Game Export

**Files:**
- Create: `src/game/gameExport.ts`
- Create: `src/routes/game/exportPlayableGame.ts`
- Create: `tests/game/gameExport.test.ts`

- [ ] **Step 1: Write failing export tests**

Create `tests/game/gameExport.test.ts`:

```ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createDefaultGameFlowData } from "../../src/game/gameFlow";
import { buildPlayableGameData, renderPlayableGameHtml } from "../../src/game/gameExport";

describe("playable game export", () => {
  it("builds playable data with entry node and choices", () => {
    const flow = createDefaultGameFlowData({
      entryNodeId: "start",
      gameNodes: [
        { id: "start", title: "开始", storyText: "你醒了", cgDesc: "醒来", cgPrompt: "wake", videoUrl: "/oss/a.mp4", state: "已完成" },
        { id: "end", title: "结局", storyText: "结束", cgDesc: "落幕", cgPrompt: "end", videoUrl: "/oss/b.mp4", state: "已完成", isEnding: true },
      ],
      gameEdges: [{ id: "e1", source: "start", target: "end", choiceText: "继续" }],
    });
    const data = buildPlayableGameData(flow);
    assert.equal(data.entryNodeId, "start");
    assert.equal(data.nodes.start.choices[0].text, "继续");
  });

  it("renders an HTML shell that loads game data", () => {
    const html = renderPlayableGameHtml("gameData.json");
    assert.match(html, /<video/);
    assert.match(html, /gameData\.json/);
    assert.match(html, /choices/);
  });
});
```

- [ ] **Step 2: Run tests and verify RED**

Run: `node_modules\\.bin\\tsx --test tests/game/*.test.ts`

Expected: FAIL because `src/game/gameExport` is missing.

- [ ] **Step 3: Implement export helpers**

Create `src/game/gameExport.ts` with `buildPlayableGameData(flow)` and `renderPlayableGameHtml(dataFileName)`.

- [ ] **Step 4: Add export route**

Create `src/routes/game/exportPlayableGame.ts` that reads the game flow, validates graph, writes:

```text
data/exports/game/{projectId}-{gameId}/gameData.json
data/exports/game/{projectId}-{gameId}/index.html
```

Return both paths.

- [ ] **Step 5: Run tests and type check**

Run:

```bash
node_modules\\.bin\\tsx --test tests/game/*.test.ts
node_modules\\.bin\\tsc --noEmit
```

Expected: PASS / exit 0.

- [ ] **Step 6: Commit**

```bash
git add src/game/gameExport.ts src/routes/game/exportPlayableGame.ts tests/game/gameExport.test.ts
git commit -m "feat: export playable game"
```

## Task 4: Agent-Facing Game Tools

**Files:**
- Create: `src/agents/gameProductionAgent/tools.ts`
- Create: `tests/game/gameAgentTools.test.ts`

- [ ] **Step 1: Write failing pure helper tests**

Create `tests/game/gameAgentTools.test.ts`:

```ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gameFlowToolKeyLabels, pickGameFlowData } from "../../src/agents/gameProductionAgent/tools";
import { createDefaultGameFlowData } from "../../src/game/gameFlow";

describe("game agent tools helpers", () => {
  it("uses game language labels", () => {
    assert.equal(gameFlowToolKeyLabels.gameNodes, "游戏剧情节点");
    assert.equal(gameFlowToolKeyLabels.gameEdges, "玩家选项有向边");
  });

  it("picks a game flow key", () => {
    const flow = createDefaultGameFlowData({ gameDesign: "赛博悬疑互动剧" });
    assert.equal(pickGameFlowData(flow, "gameDesign"), "赛博悬疑互动剧");
  });
});
```

- [ ] **Step 2: Run tests and verify RED**

Run: `node_modules\\.bin\\tsx --test tests/game/*.test.ts`

Expected: FAIL because tools file is missing.

- [ ] **Step 3: Implement helper exports and tool shell**

Create `src/agents/gameProductionAgent/tools.ts` with pure helper exports and a default tool factory using game-named tools:

- `get_gameFlowData`
- `update_gameFlowData`
- `validate_gameGraph`
- `export_playableGame`

Do not import or expose `storyboard` naming.

- [ ] **Step 4: Run tests and type check**

Run:

```bash
node_modules\\.bin\\tsx --test tests/game/*.test.ts
node_modules\\.bin\\tsc --noEmit
```

Expected: PASS / exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/agents/gameProductionAgent/tools.ts tests/game/gameAgentTools.test.ts
git commit -m "feat: add game agent tools"
```

## Task 5: Node Video-CG Bridge Route

**Files:**
- Create: `src/routes/game/generateNodeVideoCg.ts`
- Modify: `src/game/gameFlow.ts`

- [ ] **Step 1: Add node video state helper test**

Extend `tests/game/gameFlow.test.ts`:

```ts
import { updateGameNodeVideo } from "../../src/game/gameFlow";

it("updates one game node with a generated video id", () => {
  const flow = createDefaultGameFlowData({
    gameNodes: [{ id: "n1", title: "节点", storyText: "剧情", cgDesc: "画面", cgPrompt: "prompt", state: "未生成" }],
  });
  const next = updateGameNodeVideo(flow, "n1", { videoId: 7, trackId: 9, state: "生成中" });
  assert.equal(next.gameNodes[0].videoId, 7);
  assert.equal(next.gameNodes[0].trackId, 9);
  assert.equal(next.gameNodes[0].state, "生成中");
});
```

- [ ] **Step 2: Run tests and verify RED**

Run: `node_modules\\.bin\\tsx --test tests/game/*.test.ts`

Expected: FAIL because helper is missing.

- [ ] **Step 3: Implement helper and route**

Add `updateGameNodeVideo` to `src/game/gameFlow.ts`.

Create `src/routes/game/generateNodeVideoCg.ts`: validates `{ projectId, gameId, nodeId, model, mode, resolution, duration, audio }`, creates/reuses a `o_videoTrack`, creates `o_video` in `生成中`, updates the game node with `videoId`, `trackId`, `state`, then calls existing `u.Ai.Video(model).run`.

- [ ] **Step 4: Run tests and type check**

Run:

```bash
node_modules\\.bin\\tsx --test tests/game/*.test.ts
node_modules\\.bin\\tsc --noEmit
```

Expected: PASS / exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/game/gameFlow.ts src/routes/game/generateNodeVideoCg.ts tests/game/gameFlow.test.ts
git commit -m "feat: bridge game nodes to video cg generation"
```

## Task 6: Lightweight Game Workbench Entry

**Files:**
- Create: `data/game-workbench/index.html`

- [ ] **Step 1: Create standalone game workbench page**

Create a simple HTML page that:

- uses `/api/game/getGameFlowData`
- renders nodes as cards
- renders SVG arrows between positioned nodes
- allows selecting a node to edit title/story/cg prompt
- saves via `/api/game/saveGameFlowData`
- exports via `/api/game/exportPlayableGame`

- [ ] **Step 2: Manual smoke test**

Open the file directly or serve through the app static folder once registered.

Expected: page loads without external build step.

- [ ] **Step 3: Commit**

```bash
git add data/game-workbench/index.html
git commit -m "feat: add lightweight game workbench"
```

## Task 7: Verification And Push

**Files:**
- All changed files

- [ ] **Step 1: Run game tests**

Run: `node_modules\\.bin\\tsx --test tests/game/*.test.ts`

Expected: PASS.

- [ ] **Step 2: Run TypeScript check**

Run: `node_modules\\.bin\\tsc --noEmit`

Expected: exit 0, or document environment-only blockers.

- [ ] **Step 3: Inspect git diff**

Run:

```bash
git status --short
git log --oneline -6
```

Expected: clean worktree and task commits.

- [ ] **Step 4: Push branch**

Run:

```bash
git push -u origin feature/game-generation-platform
```

Expected: branch pushed.
