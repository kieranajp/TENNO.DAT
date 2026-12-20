import type { Node, NodeCompletion, StarChartProgress } from '../entities/node'

export type {
  NodeWithCompletion,
  PlanetProgress,
  SystemProgress,
  StarChartProgress,
} from '../entities/node'

export interface NodeRepository {
  findAllAsMap(): Promise<Map<string, Node>>
  upsertCompletions(playerId: string, completions: NodeCompletion[]): Promise<void>
  getStarChartMasteryXP(playerId: string): Promise<number>
  getNodesWithCompletion(playerId: string, steelPath: boolean): Promise<StarChartProgress>
}
