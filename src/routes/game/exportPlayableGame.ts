import express from "express";
import fs from "fs/promises";
import path from "path";
import { z } from "zod";
import { success, error } from "@/lib/responseFormat";
import { validateFields } from "@/middleware/middleware";
import u from "@/utils";
import { buildPlayableGameData, renderPlayableGameHtml } from "@/game/gameExport";
import { buildGameWorkspaceKey, parseGameFlowData, validateGameGraph } from "@/game/gameFlow";

const router = express.Router();

export default router.post(
  "/",
  validateFields({
    projectId: z.number(),
    gameId: z.number().optional(),
  }),
  async (req, res) => {
    const { projectId, gameId = 0 }: { projectId: number; gameId?: number } = req.body;

    const row = await u
      .db("o_agentWorkData")
      .where("projectId", projectId)
      .andWhere("episodesId", gameId)
      .andWhere("key", buildGameWorkspaceKey())
      .select("data")
      .first();

    if (!row?.data) {
      return res.status(400).send(error("请先保存游戏工作区数据"));
    }

    let flow;
    try {
      flow = parseGameFlowData(JSON.parse(row.data));
    } catch (err) {
      return res.status(400).send(error(`游戏工作区数据损坏：${u.error(err).message}`));
    }

    const graphIssues = validateGameGraph(flow);
    if (graphIssues.length) {
      return res.status(400).send(error("游戏节点图校验失败", { graphIssues }));
    }

    const exportDir = u.getPath(["exports", "game", `${projectId}-${gameId}`]);
    const dataPath = path.join(exportDir, "gameData.json");
    const htmlPath = path.join(exportDir, "index.html");

    await fs.mkdir(exportDir, { recursive: true });
    await fs.writeFile(dataPath, JSON.stringify(buildPlayableGameData(flow), null, 2), "utf-8");
    await fs.writeFile(htmlPath, renderPlayableGameHtml("gameData.json"), "utf-8");

    return res.status(200).send(
      success({
        htmlPath,
        dataPath,
      }),
    );
  },
);
