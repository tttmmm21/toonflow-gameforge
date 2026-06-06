import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildGameWorkspaceKey, createDefaultGameFlowData, gameFlowDataSchema, validateGameGraph } from "../../src/game/gameFlow";

describe("gameFlowDataSchema", () => {
  it("uses a game-specific workspace key", () => {
    assert.equal(buildGameWorkspaceKey(), "gameProductionAgent");
  });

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
