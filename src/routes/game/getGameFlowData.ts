import express from "express";
import { z } from "zod";
import { success, error } from "@/lib/responseFormat";
import { validateFields } from "@/middleware/middleware";
import u from "@/utils";
import { buildGameWorkspaceKey, createDefaultGameFlowData, parseGameFlowData } from "@/game/gameFlow";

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
      return res.status(200).send(success(createDefaultGameFlowData()));
    }

    try {
      return res.status(200).send(success(parseGameFlowData(JSON.parse(row.data))));
    } catch (err) {
      return res.status(400).send(error(`游戏工作区数据损坏：${u.error(err).message}`));
    }
  },
);
