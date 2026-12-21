import {
  STAR_CHART_SYSTEMS,
  getRegion,
  regionOrder,
  type StarChartSystem,
} from '@warframe-tracker/shared'

export type NodeType = 'mission' | 'junction' | 'railjack'

export interface Node {
  id: number
  nodeKey: string
  name: string
  planet: string
  nodeType: NodeType
  missionType: string | null
  masteryXp: number
}

export interface NodeCompletion {
  nodeKey: string
  completes: number
  isSteelPath: boolean
}

export interface NodeWithCompletion extends Node {
  completed: boolean
}

interface Progress {
  completed: number
  total: number
  xpEarned: number
  xpTotal: number
}

export interface PlanetProgress extends Progress {
  name: string
  grantsMastery: boolean
  nodes: NodeWithCompletion[]
}

export interface SystemProgress extends Progress {
  id: StarChartSystem
  label: string
  hasSteelPath: boolean
  planets: PlanetProgress[]
}

export interface StarChartProgress {
  systems: SystemProgress[]
  /** Mastery-bearing nodes only (masteryXp > 0), across all systems */
  summary: {
    completedNodes: number
    totalNodes: number
    completedXP: number
    totalXP: number
  }
}

function tally(nodes: NodeWithCompletion[]): Progress {
  const done = nodes.filter(n => n.completed)
  return {
    completed: done.length,
    total: nodes.length,
    xpEarned: done.reduce((sum, n) => sum + n.masteryXp, 0),
    xpTotal: nodes.reduce((sum, n) => sum + n.masteryXp, 0),
  }
}

function sumProgress(items: Progress[]): Progress {
  return items.reduce(
    (acc, p) => ({
      completed: acc.completed + p.completed,
      total: acc.total + p.total,
      xpEarned: acc.xpEarned + p.xpEarned,
      xpTotal: acc.xpTotal + p.xpTotal,
    }),
    { completed: 0, total: 0, xpEarned: 0, xpTotal: 0 }
  )
}

/**
 * Group nodes into systems → planets, ordered per the shared REGIONS config.
 * Within a system, mastery-granting regions come first; within a planet,
 * nodes that award mastery come first.
 *
 * Steel Path: junctions have no Steel Path variant so they're dropped, and
 * systems without Steel Path (Railjack) come back with no planets.
 */
export function buildStarChartProgress(nodes: NodeWithCompletion[], steelPath: boolean): StarChartProgress {
  const byPlanet = new Map<string, NodeWithCompletion[]>()
  for (const node of nodes) {
    if (steelPath && node.nodeType === 'junction') continue
    const list = byPlanet.get(node.planet) ?? []
    list.push(node)
    byPlanet.set(node.planet, list)
  }

  const planetNames = [...byPlanet.keys()].sort((a, b) => {
    const ra = getRegion(a)
    const rb = getRegion(b)
    if (ra.grantsMastery !== rb.grantsMastery) return ra.grantsMastery ? -1 : 1
    return regionOrder(a) - regionOrder(b) || a.localeCompare(b)
  })

  const systems: SystemProgress[] = STAR_CHART_SYSTEMS.map(system => {
    const available = !steelPath || system.hasSteelPath
    const planets: PlanetProgress[] = available
      ? planetNames
          .filter(name => getRegion(name).system === system.id)
          .map(name => {
            const region = getRegion(name)
            const planetNodes = [...byPlanet.get(name)!].sort(
              (a, b) => Number(b.masteryXp > 0) - Number(a.masteryXp > 0)
            )
            return {
              name,
              grantsMastery: region.grantsMastery,
              ...tally(planetNodes),
              nodes: planetNodes,
            }
          })
      : []

    return {
      id: system.id,
      label: system.label,
      hasSteelPath: system.hasSteelPath,
      ...sumProgress(planets),
      planets,
    }
  })

  const masteryNodes = systems
    .flatMap(s => s.planets)
    .flatMap(p => p.nodes)
    .filter(n => n.masteryXp > 0)
  const totals = tally(masteryNodes)

  return {
    systems,
    summary: {
      completedNodes: totals.completed,
      totalNodes: totals.total,
      completedXP: totals.xpEarned,
      totalXP: totals.xpTotal,
    },
  }
}
