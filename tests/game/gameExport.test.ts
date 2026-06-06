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
