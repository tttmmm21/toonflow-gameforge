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
