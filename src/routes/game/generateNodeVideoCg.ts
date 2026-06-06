import express from "express";
import { z } from "zod";
import { v4 as uuidv4 } from "uuid";
import { success, error } from "@/lib/responseFormat";
import { validateFields } from "@/middleware/middleware";
import u from "@/utils";
import { buildGameWorkspaceKey, parseGameFlowData, updateGameNodeVideo } from "@/game/gameFlow";

const router = express.Router();

type VideoModelKey = `${string}:${string}`;
type ParsedVideoMode = (
  | "singleImage"
  | "startEndRequired"
  | "endFrameOptional"
  | "startFrameOptional"
  | "text"
  | (`videoReference:${number}` | `imageReference:${number}` | `audioReference:${number}`)[]
)[];

function parseVideoMode(mode: string): ParsedVideoMode {
  if (typeof mode === "string" && mode.startsWith('["') && mode.endsWith('"]')) {
    try {
      return JSON.parse(mode) as ParsedVideoMode;
    } catch {}
  }
  return [mode] as ParsedVideoMode;
}

async function saveGameFlow(projectId: number, gameId: number, data: unknown) {
  await u
    .db("o_agentWorkData")
    .where("projectId", projectId)
    .andWhere("episodesId", gameId)
    .andWhere("key", buildGameWorkspaceKey())
    .update({
      data: JSON.stringify(data),
      updateTime: Date.now(),
    });
}

export default router.post(
  "/",
  validateFields({
    projectId: z.number(),
    gameId: z.number().optional(),
    nodeId: z.string().min(1),
    model: z.string().regex(/^[^:]+:.+$/, "模型格式必须为 vendor:model"),
    mode: z.string(),
    resolution: z.string(),
    duration: z.number(),
    audio: z.boolean().optional(),
  }),
  async (req, res) => {
    const {
      projectId,
      gameId = 0,
      nodeId,
      model,
      mode,
      resolution,
      duration,
      audio,
    }: {
      projectId: number;
      gameId?: number;
      nodeId: string;
      model: string;
      mode: string;
      resolution: string;
      duration: number;
      audio?: boolean;
    } = req.body;
    const videoModel = model as VideoModelKey;

    const workspaceRow = await u
      .db("o_agentWorkData")
      .where("projectId", projectId)
      .andWhere("episodesId", gameId)
      .andWhere("key", buildGameWorkspaceKey())
      .select("id", "data")
      .first();

    if (!workspaceRow?.data) {
      return res.status(400).send(error("请先保存游戏工作区数据"));
    }

    let flow;
    try {
      flow = parseGameFlowData(JSON.parse(workspaceRow.data));
    } catch (err) {
      return res.status(400).send(error(`游戏工作区数据损坏：${u.error(err).message}`));
    }

    const node = flow.gameNodes.find((item) => item.id === nodeId);
    if (!node) {
      return res.status(400).send(error(`游戏节点不存在：${nodeId}`));
    }

    const trackId = node.trackId ?? Date.now();
    if (!node.trackId) {
      await u.db("o_videoTrack").insert({
        id: trackId,
        projectId,
        scriptId: gameId,
        duration,
        prompt: node.cgPrompt,
        state: "生成中",
      });
    } else {
      await u.db("o_videoTrack").where("id", trackId).update({
        duration,
        prompt: node.cgPrompt,
        state: "生成中",
      });
    }

    const videoPath = `/${projectId}/video/${uuidv4()}.mp4`;
    const [videoId] = await u.db("o_video").insert({
      filePath: videoPath,
      time: Date.now(),
      state: "生成中",
      scriptId: gameId,
      projectId,
      videoTrackId: trackId,
    });

    const nextFlow = updateGameNodeVideo(flow, nodeId, { videoId, trackId, state: "生成中", reason: undefined });
    await saveGameFlow(projectId, gameId, nextFlow);

    res.status(200).send(success({ videoId, trackId }));

    const ratio = await u.db("o_project").select("videoRatio").where("id", projectId).first();
    const aiVideo = u.Ai.Video(videoModel);
    aiVideo
      .run(
        {
          prompt: node.cgPrompt,
          referenceList: [],
          mode: parseVideoMode(mode),
          duration,
          aspectRatio: (ratio?.videoRatio as "16:9" | "9:16") || "16:9",
          resolution,
          audio,
        },
        {
          projectId,
          taskClass: "游戏视频生成",
          describe: "根据游戏节点提示词生成视频CG",
          relatedObjects: JSON.stringify({ projectId, gameId, nodeId, videoId, type: "游戏视频CG" }),
        },
      )
      .then(async () => await aiVideo.save(videoPath))
      .then(async () => {
        const videoUrl = await u.oss.getFileUrl(videoPath);
        const latestRow = await u
          .db("o_agentWorkData")
          .where("projectId", projectId)
          .andWhere("episodesId", gameId)
          .andWhere("key", buildGameWorkspaceKey())
          .select("data")
          .first();
        const latestFlow = parseGameFlowData(JSON.parse(latestRow?.data ?? "{}"));

        await u.db("o_video").where("id", videoId).update({ state: "生成成功" });
        await u.db("o_videoTrack").where("id", trackId).update({ state: "已完成", videoId });
        await saveGameFlow(projectId, gameId, updateGameNodeVideo(latestFlow, nodeId, { videoId, trackId, videoUrl, state: "已完成" }));
      })
      .catch(async (err: any) => {
        const reason = u.error(err).message;
        await u.db("o_video").where("id", videoId).update({ state: "生成失败", errorReason: reason });
        await u.db("o_videoTrack").where("id", trackId).update({ state: "生成失败", reason });

        const latestRow = await u
          .db("o_agentWorkData")
          .where("projectId", projectId)
          .andWhere("episodesId", gameId)
          .andWhere("key", buildGameWorkspaceKey())
          .select("data")
          .first();
        if (latestRow?.data) {
          const latestFlow = parseGameFlowData(JSON.parse(latestRow.data));
          await saveGameFlow(projectId, gameId, updateGameNodeVideo(latestFlow, nodeId, { videoId, trackId, state: "生成失败", reason }));
        }
      });
  },
);
