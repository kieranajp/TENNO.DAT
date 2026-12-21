import { describe, it, expect } from 'vitest'
import { buildStarChartProgress, type NodeWithCompletion } from './node'

let nextId = 1
function node(planet: string, overrides: Partial<NodeWithCompletion> = {}): NodeWithCompletion {
  const id = nextId++
  return {
    id,
    nodeKey: `Node${id}`,
    name: `Node ${id}`,
    planet,
    nodeType: 'mission',
    missionType: 'Exterminate',
    masteryXp: 100,
    completed: false,
    ...overrides,
  }
}

const fixture = (): NodeWithCompletion[] => [
  node('Lua', { masteryXp: 0, completed: true }),
  node('Venus', { completed: true }),
  node('Earth', { completed: true }),
  node('Earth'),
  node('Earth', { nodeType: 'junction', masteryXp: 1000, completed: true }),
  node('Perita', { masteryXp: 250 }),
  node('Fornax', { masteryXp: 150, completed: true }),
  node('Saturn Proxima', { nodeType: 'railjack', masteryXp: 0 }),
  node('Dark Refractory', { masteryXp: 0 }),
  node('Brand New Place', { masteryXp: 0 }),
]

const systemOf = (progress: ReturnType<typeof buildStarChartProgress>, id: string) =>
  progress.systems.find(s => s.id === id)!

describe('buildStarChartProgress', () => {
  it('returns every system in a fixed order', () => {
    const progress = buildStarChartProgress(fixture(), false)
    expect(progress.systems.map(s => s.id)).toEqual(['origin', 'tau', 'proxima', 'other'])
  })

  it('buckets planets into their systems', () => {
    const progress = buildStarChartProgress(fixture(), false)
    expect(systemOf(progress, 'tau').planets.map(p => p.name)).toEqual(['Fornax', 'Perita'])
    expect(systemOf(progress, 'proxima').planets.map(p => p.name)).toEqual(['Saturn Proxima'])
    expect(systemOf(progress, 'other').planets.map(p => p.name)).toEqual(['Dark Refractory', 'Brand New Place'])
  })

  it('orders Origin by progression with zero-mastery locations sunk to the bottom', () => {
    const progress = buildStarChartProgress(fixture(), false)
    expect(systemOf(progress, 'origin').planets.map(p => p.name)).toEqual(['Earth', 'Venus', 'Lua'])
  })

  it('flags mastery per planet', () => {
    const origin = systemOf(buildStarChartProgress(fixture(), false), 'origin')
    expect(origin.planets.find(p => p.name === 'Earth')).toMatchObject({ grantsMastery: true })
    expect(origin.planets.find(p => p.name === 'Lua')).toMatchObject({ grantsMastery: false })
  })

  it('lists zero-mastery nodes after mastery nodes within a planet', () => {
    const nodes = [
      node('Fornax', { name: 'B off-set', masteryXp: 0 }),
      node('Fornax', { name: 'A mastery', masteryXp: 150 }),
      node('Fornax', { name: 'C off-set', masteryXp: 0 }),
      node('Fornax', { name: 'D mastery', masteryXp: 250 }),
    ]
    const fornax = systemOf(buildStarChartProgress(nodes, false), 'tau').planets[0]
    expect(fornax.nodes.map(n => n.name)).toEqual(['A mastery', 'D mastery', 'B off-set', 'C off-set'])
  })

  it('totals each planet and system', () => {
    const origin = systemOf(buildStarChartProgress(fixture(), false), 'origin')
    expect(origin.planets[0]).toMatchObject({ name: 'Earth', completed: 2, total: 3, xpEarned: 1100, xpTotal: 1200 })
    expect(origin).toMatchObject({ completed: 4, total: 5, xpEarned: 1200, xpTotal: 1300 })
  })

  it('summary counts only mastery-bearing nodes', () => {
    const { summary } = buildStarChartProgress(fixture(), false)
    // Earth ×3 (incl. junction), Venus, Perita, Fornax
    expect(summary).toEqual({ completedNodes: 4, totalNodes: 6, completedXP: 1350, totalXP: 1700 })
  })

  describe('Steel Path', () => {
    it('keeps completed and incomplete junctions, with their XP', () => {
      const nodes = [
        node('Earth', { masteryXp: 100, completed: true }),
        node('Earth', { nodeType: 'junction', masteryXp: 1000, completed: true }),
        node('Venus', { nodeType: 'junction', masteryXp: 1000, completed: false }),
      ]
      const progress = buildStarChartProgress(nodes, true)
      const origin = systemOf(progress, 'origin')

      expect(origin.planets.find(p => p.name === 'Earth')).toMatchObject({ total: 2, xpEarned: 1100, xpTotal: 1100 })
      expect(origin.planets.find(p => p.name === 'Venus')).toMatchObject({ total: 1, xpEarned: 0, xpTotal: 1000 })
      expect(progress.summary).toEqual({ completedNodes: 2, totalNodes: 3, completedXP: 1100, totalXP: 2100 })
    })

    it('returns Railjack with no planets', () => {
      const proxima = systemOf(buildStarChartProgress(fixture(), true), 'proxima')
      expect(proxima).toMatchObject({ hasSteelPath: false, planets: [], total: 0 })
    })

    it('excludes Railjack but not junctions from the summary', () => {
      const { summary } = buildStarChartProgress(fixture(), true)
      expect(summary.totalNodes).toBe(6)
      expect(summary.totalXP).toBe(1700)
    })
  })

  it('handles no nodes', () => {
    const progress = buildStarChartProgress([], false)
    expect(progress.systems.every(s => s.planets.length === 0)).toBe(true)
    expect(progress.summary).toEqual({ completedNodes: 0, totalNodes: 0, completedXP: 0, totalXP: 0 })
  })
})
