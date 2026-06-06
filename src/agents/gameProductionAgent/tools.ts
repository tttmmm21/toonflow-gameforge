import { tool, jsonSchema, Tool } from "ai";
import { z } from "zod";
import ResTool from "@/socket/resTool";
import { GameFlowData, gameFlowDataSchema } from "@/game/gameFlow";

export const gameFlowToolKeyLabels: Record<keyof GameFlowData, string> = {
  gameDesign: "游戏设计",
  nodeGraphPlan: "游戏节点规划",
  assets: "游戏资产",
  gameNodes: "游戏剧情节点",
  gameEdges: "玩家选项有向边",
  entryNodeId: "起始节点",
  exportInfo: "导出信息",
};

export function pickGameFlowData<Key extends keyof GameFlowData>(flow: GameFlowData, key: Key): GameFlowData[Key] {
  return flow[key];
}

const gameFlowKeySchema = z.enum(Object.keys(gameFlowDataSchema.shape) as [keyof GameFlowData, ...Array<keyof GameFlowData>]);

interface ToolConfig {
  resTool: ResTool;
  toolsNames?: string[];
  msg: ReturnType<ResTool["newMessage"]>;
}

function socketRequest<T>(resTool: ResTool, eventName: string, payload: Record<string, unknown>): Promise<T> {
  return new Promise((resolve) => {
    resTool.socket.emit(eventName, payload, (res: T) => resolve(res));
  });
}

export default (toolConfig: ToolConfig) => {
  const { resTool, toolsNames, msg } = toolConfig;
  const tools: Record<string, Tool> = {
    get_gameFlowData: tool({
      description: "获取游戏工作区数据",
      inputSchema: jsonSchema<{ key: keyof GameFlowData }>(
        z
          .object({
            key: gameFlowKeySchema.describe("游戏工作区数据 key"),
          })
          .toJSONSchema(),
      ),
      execute: async ({ key }) => {
        const thinking = msg.thinking(`正在获取${gameFlowToolKeyLabels[key]}...`);
        const flowData = await socketRequest<GameFlowData>(resTool, "getGameFlowData", { key });
        const value = pickGameFlowData(flowData, key);

        thinking.appendText(`获取到${gameFlowToolKeyLabels[key]}:\n${JSON.stringify(value, null, 2)}`);
        thinking.updateTitle(`获取${gameFlowToolKeyLabels[key]}完成`);
        thinking.complete();
        return value;
      },
    }),
    update_gameFlowData: tool({
      description: "更新游戏工作区数据",
      inputSchema: jsonSchema<{ key: keyof GameFlowData; value: unknown }>(
        z
          .object({
            key: gameFlowKeySchema.describe("游戏工作区数据 key"),
            value: z.any().describe("需要写入的数据"),
          })
          .toJSONSchema(),
      ),
      execute: async ({ key, value }) => {
        const thinking = msg.thinking(`正在更新${gameFlowToolKeyLabels[key]}...`);
        const result = await socketRequest(resTool, "updateGameFlowData", { key, value });

        thinking.appendText(`已更新${gameFlowToolKeyLabels[key]}`);
        thinking.updateTitle(`更新${gameFlowToolKeyLabels[key]}完成`);
        thinking.complete();
        return result ?? "更新成功";
      },
    }),
    validate_gameGraph: tool({
      description: "校验游戏节点图和玩家选项连接",
      inputSchema: jsonSchema<Record<string, never>>(z.object({}).toJSONSchema()),
      execute: async () => {
        const thinking = msg.thinking("正在校验游戏节点图...");
        const result = await socketRequest(resTool, "validateGameGraph", {});

        thinking.appendText(JSON.stringify(result, null, 2));
        thinking.updateTitle("游戏节点图校验完成");
        thinking.complete();
        return result;
      },
    }),
    export_playableGame: tool({
      description: "导出可试玩互动游戏",
      inputSchema: jsonSchema<Record<string, never>>(z.object({}).toJSONSchema()),
      execute: async () => {
        const thinking = msg.thinking("正在导出可试玩游戏...");
        const result = await socketRequest(resTool, "exportPlayableGame", {});

        thinking.appendText(JSON.stringify(result, null, 2));
        thinking.updateTitle("可试玩游戏导出完成");
        thinking.complete();
        return result;
      },
    }),
  };

  return toolsNames ? Object.fromEntries(Object.entries(tools).filter(([name]) => toolsNames.includes(name))) : tools;
};
