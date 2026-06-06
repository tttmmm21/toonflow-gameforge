import express from "express";
import { z } from "zod";
import { success, error } from "@/lib/responseFormat";
import { validateFields } from "@/middleware/middleware";
import u from "@/utils";
import { buildGameWorkspaceKey, parseGameFlowData, validateGameGraph } from "@/game/gameFlow";

const router = express.Router();

export default router.post(
  "/",
  validateFields({
    projectId: z.number(),
    gameId: z.number().optional(),
    data: z.any(),
    allowGraphIssues: z.boolean().optional(),
  }),
  async (req, res) => {
    const { projectId, gameId = 0, allowGraphIssues = false }: { projectId: number; gameId?: number; allowGraphIssues?: boolean } = req.body;

    let data;
    try {
      data = parseGameFlowData(req.body.data);
    } catch (err) {
      return res.status(400).send(error(`游戏工作区数据格式错误：${u.error(err).message}`));
    }

    const graphIssues = validateGameGraph(data);
    if (graphIssues.length && !allowGraphIssues) {
      return res.status(400).send(error("游戏节点图校验失败", { graphIssues }));
    }

    const key = buildGameWorkspaceKey();
    const existed = await u.db("o_agentWorkData").where("projectId", projectId).andWhere("episodesId", gameId).andWhere("key", key).first();
    const payload = {
      projectId,
      episodesId: gameId,
      key,
      data: JSON.stringify(data),
      updateTime: Date.now(),
    };

    if (existed) {
      await u.db("o_agentWorkData").where("id", existed.id).update(payload);
    } else {
      await u.db("o_agentWorkData").insert({
        ...payload,
        createTime: Date.now(),
      });
    }

    return res.status(200).send(success({ graphIssues }));
  },
);
