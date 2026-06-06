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
export type GameNodeVideoPatch = Partial<Pick<GameNode, "videoId" | "trackId" | "videoUrl" | "state" | "reason">>;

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

export function buildGameWorkspaceKey(): string {
  return "gameProductionAgent";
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

export function updateGameNodeVideo(flow: GameFlowData, nodeId: string, patch: GameNodeVideoPatch): GameFlowData {
  return createDefaultGameFlowData({
    ...flow,
    gameNodes: flow.gameNodes.map((node) => (node.id === nodeId ? { ...node, ...patch } : node)),
  });
}
