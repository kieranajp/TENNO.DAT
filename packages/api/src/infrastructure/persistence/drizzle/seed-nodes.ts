import { inArray, notInArray, sql } from 'drizzle-orm'
import { REGION_NAMES, getRegion } from '@warframe-tracker/shared'
import { db, schema } from './connection'
import { createLogger } from '../../logger'
import {
  parseRailjackPlanet,
  isMissionNodeKey,
  normalisePlanetName,
  JUNCTION_XP,
  DEFAULT_NODE_XP,
  RAILJACK_NODE_XP,
  JUNCTIONS,
  ZERO_MASTERY_NODES,
  TAU_NODE_OVERRIDES,
  FORNAX_NON_MASTERY_NODES,
} from './seed-utils'

const log = createLogger('SeedNodes')

// FrameHub node structure
interface FrameHubNode {
  name: string
  type: number
  faction: number
  lvl: [number, number]
  xp?: number
}

// Warframestat node structure (has mission type info)
interface WarframestatNode {
  value: string
  enemy?: string
  type?: string // Mission type: Capture, Defense, Survival, etc.
}

async function seedNodes() {
  // Fetch warframestat data first (has mission types for all nodes)
  log.info('Fetching nodes from warframestat...')
  const warframestatResponse = await fetch('https://api.warframestat.us/solNodes/')
  if (!warframestatResponse.ok) {
    throw new Error(`Failed to fetch warframestat nodes: ${warframestatResponse.status}`)
  }
  const warframestatData = await warframestatResponse.json() as Record<string, WarframestatNode>

  log.info('Fetching nodes from FrameHub...')

  // Fetch curated node data from FrameHub (has XP values)
  const frameHubResponse = await fetch('https://raw.githubusercontent.com/Paroxity/FrameHub/main/src/resources/nodes.json')
  if (!frameHubResponse.ok) {
    throw new Error(`Failed to fetch FrameHub nodes: ${frameHubResponse.status}`)
  }
  const frameHubData = await frameHubResponse.json() as Record<string, Record<string, FrameHubNode>>

  // Build mission nodes from FrameHub, enriched with mission types from warframestat
  const missionNodes: Array<{ nodeKey: string; name: string; planet: string; nodeType: 'mission'; missionType: string | null; masteryXp: number }> = []

  const unknownPlanets = new Set<string>()

  for (const [rawPlanet, nodes] of Object.entries(frameHubData)) {
    const planet = normalisePlanetName(rawPlanet)
    if (!(REGION_NAMES as string[]).includes(planet)) unknownPlanets.add(planet)

    for (const [nodeKey, node] of Object.entries(nodes)) {
      // SolNodes, SettlementNodes (Phobos) and TauNodes; skip ClanNodes (Dark Sector)
      if (!isMissionNodeKey(nodeKey)) continue

      const override = TAU_NODE_OVERRIDES[nodeKey]
      // Mission type from warframestat if available (it has no Tau nodes yet)
      const missionType = override?.missionType ?? warframestatData[nodeKey]?.type ?? null

      const masteryXp = !getRegion(planet).grantsMastery || ZERO_MASTERY_NODES.has(nodeKey)
        ? 0
        : (node.xp ?? DEFAULT_NODE_XP)

      missionNodes.push({
        nodeKey,
        name: override?.name ?? node.name.trim(),
        planet,
        nodeType: 'mission',
        missionType,
        masteryXp,
      })
    }
  }

  if (unknownPlanets.size > 0) {
    log.warn(`Planets missing from REGIONS (will show under "Other", 0 XP): ${[...unknownPlanets].join(', ')}`)
  }

  log.info(`FrameHub: ${missionNodes.length} mission nodes`)

  // Build Railjack nodes from warframestat (CrewBattleNodes)
  const railjackNodes = Object.entries(warframestatData)
    .filter(([key]) => key.startsWith('CrewBattleNode'))
    .map(([key, node]) => ({
      nodeKey: key,
      name: node.value.replace(/\s*\([^)]+\)\s*$/, '').trim(),
      planet: parseRailjackPlanet(node.value),
      nodeType: 'railjack' as const,
      missionType: node.type || null,
      masteryXp: RAILJACK_NODE_XP,
    }))

  log.info(`Warframestat: ${railjackNodes.length} Railjack nodes`)

  // Add hardcoded junctions (no mission type)
  const junctionNodes = JUNCTIONS.map(j => ({
    nodeKey: j.key,
    name: j.name,
    planet: j.planet,
    nodeType: 'junction' as const,
    missionType: null,
    masteryXp: JUNCTION_XP,
  }))

  const frameHubKeys = new Set(missionNodes.map(n => n.nodeKey))
  const fornaxNonMasteryNodes = FORNAX_NON_MASTERY_NODES
    .filter(n => !frameHubKeys.has(n.key))
    .map(n => ({
      nodeKey: n.key,
      name: n.name,
      planet: 'Fornax',
      nodeType: 'mission' as const,
      missionType: n.missionType,
      masteryXp: 0,
    }))

  const nodesToInsert = [...missionNodes, ...fornaxNonMasteryNodes, ...railjackNodes, ...junctionNodes]

  log.info(`Total: ${nodesToInsert.length} masterable nodes`)
  log.info(`  - Missions: ${missionNodes.length}`)
  log.info(`  - Fornax non-mastery: ${fornaxNonMasteryNodes.length}`)
  log.info(`  - Railjack: ${railjackNodes.length}`)
  log.info(`  - Junctions: ${junctionNodes.length}`)

  const totalXp = nodesToInsert.reduce((sum, n) => sum + n.masteryXp, 0)
  log.info(`  - Total XP: ${totalXp.toLocaleString()}`)

  // Upsert on nodeKey so existing player completions survive a reseed
  log.info('Upserting nodes...')
  const BATCH_SIZE = 100
  for (let i = 0; i < nodesToInsert.length; i += BATCH_SIZE) {
    const batch = nodesToInsert.slice(i, i + BATCH_SIZE)
    await db
      .insert(schema.nodes)
      .values(batch)
      .onConflictDoUpdate({
        target: schema.nodes.nodeKey,
        set: {
          name: sql`excluded.name`,
          planet: sql`excluded.planet`,
          nodeType: sql`excluded.node_type`,
          missionType: sql`excluded.mission_type`,
          masteryXp: sql`excluded.mastery_xp`,
        },
      })
    log.info(`Upserted ${Math.min(i + BATCH_SIZE, nodesToInsert.length)}/${nodesToInsert.length}`)
  }

  // Remove nodes that no longer exist upstream (and their completions)
  const seededKeys = nodesToInsert.map(n => n.nodeKey)
  const stale = await db
    .select({ id: schema.nodes.id, nodeKey: schema.nodes.nodeKey })
    .from(schema.nodes)
    .where(notInArray(schema.nodes.nodeKey, seededKeys))
  if (stale.length > 0) {
    const staleIds = stale.map(n => n.id)
    await db.delete(schema.playerNodes).where(inArray(schema.playerNodes.nodeId, staleIds))
    await db.delete(schema.nodes).where(inArray(schema.nodes.id, staleIds))
    log.info(`Removed ${stale.length} stale nodes: ${stale.map(n => n.nodeKey).join(', ')}`)
  }

  log.info('Node seed complete!')
  process.exit(0)
}

seedNodes().catch((error) => {
  log.error('Node seed failed', error instanceof Error ? error : undefined)
  process.exit(1)
})
