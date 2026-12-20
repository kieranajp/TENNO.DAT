import { eq, sql, and } from 'drizzle-orm'
import type { DrizzleDb } from './connection'
import { nodes, playerNodes } from './schema'
import { buildStarChartProgress, type Node, type NodeCompletion, type NodeType } from '../../../domain/entities/node'
import type { NodeRepository, StarChartProgress } from '../../../domain/ports/node-repository'

export class DrizzleNodeRepository implements NodeRepository {
  constructor(private db: DrizzleDb) {}

  async findAllAsMap(): Promise<Map<string, Node>> {
    const results = await this.db.select().from(nodes)
    const map = new Map<string, Node>()
    for (const row of results) {
      map.set(row.nodeKey, {
        id: row.id,
        nodeKey: row.nodeKey,
        name: row.name,
        planet: row.planet,
        nodeType: row.nodeType as NodeType,
        missionType: row.missionType,
        masteryXp: row.masteryXp,
      })
    }
    return map
  }

  async upsertCompletions(playerId: string, completions: NodeCompletion[]): Promise<void> {
    if (completions.length === 0) return

    const nodesMap = await this.findAllAsMap()

    // Map completions to database records, filtering out unknown nodes
    const records = completions
      .map(completion => {
        const node = nodesMap.get(completion.nodeKey)
        if (!node) return null
        return {
          playerId,
          nodeId: node.id,
          completes: completion.completes,
          isSteelPath: completion.isSteelPath,
        }
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)

    if (records.length === 0) return

    // Batch upsert - single query instead of N queries
    await this.db
      .insert(playerNodes)
      .values(records)
      .onConflictDoUpdate({
        target: [playerNodes.playerId, playerNodes.nodeId, playerNodes.isSteelPath],
        set: {
          completes: sql`excluded.completes`,
          syncedAt: new Date(),
        },
      })
  }

  async getStarChartMasteryXP(playerId: string): Promise<number> {
    const result = await this.db
      .select({
        totalXp: sql<number>`coalesce(sum(${nodes.masteryXp}), 0)::int`,
      })
      .from(playerNodes)
      .innerJoin(nodes, eq(playerNodes.nodeId, nodes.id))
      .where(
        and(
          eq(playerNodes.playerId, playerId),
          sql`${playerNodes.completes} > 0`
        )
      )

    return result[0]?.totalXp ?? 0
  }

  async getNodesWithCompletion(playerId: string, steelPath: boolean): Promise<StarChartProgress> {
    // Get all nodes with their completion status
    const results = await this.db
      .select({
        id: nodes.id,
        nodeKey: nodes.nodeKey,
        name: nodes.name,
        planet: nodes.planet,
        nodeType: nodes.nodeType,
        missionType: nodes.missionType,
        masteryXp: nodes.masteryXp,
        completes: playerNodes.completes,
      })
      .from(nodes)
      .leftJoin(
        playerNodes,
        and(
          eq(playerNodes.nodeId, nodes.id),
          eq(playerNodes.playerId, playerId),
          eq(playerNodes.isSteelPath, steelPath)
        )
      )
      .orderBy(nodes.planet, nodes.nodeType, nodes.name)

    return buildStarChartProgress(
      results.map(row => ({
        id: row.id,
        nodeKey: row.nodeKey,
        name: row.name,
        planet: row.planet,
        nodeType: row.nodeType as NodeType,
        missionType: row.missionType,
        masteryXp: row.masteryXp,
        completed: (row.completes ?? 0) > 0,
      })),
      steelPath
    )
  }
}
