/**
 * Star chart regions: single source of truth for which system a planet/region
 * belongs to, whether its nodes award mastery, and display order.
 *
 * Adding a region = add an entry to REGIONS (insertion order is display order
 * within its system) + `pnpm db:seed-nodes`.
 */

export const STAR_CHART_SYSTEMS = [
  { id: 'origin', label: 'Origin', hasSteelPath: true },
  { id: 'tau', label: 'Tau', hasSteelPath: true },
  { id: 'proxima', label: 'Proxima', hasSteelPath: false },
  { id: 'other', label: 'Other', hasSteelPath: true },
] as const

export type StarChartSystem = (typeof STAR_CHART_SYSTEMS)[number]['id']

/** Mastery rotation schedules. Only one exists so far. */
export type RegionRotation = 'tau-alternating-2h'

export interface RegionConfig {
  system: StarChartSystem
  grantsMastery: boolean
  rotation?: RegionRotation
}

const origin = (grantsMastery: boolean): RegionConfig => ({ system: 'origin', grantsMastery })
const proxima: RegionConfig = { system: 'proxima', grantsMastery: false }

export const REGIONS = {
  // Origin system, in progression order
  Earth: origin(true),
  Venus: origin(true),
  Mercury: origin(true),
  Mars: origin(true),
  Phobos: origin(true),
  Ceres: origin(true),
  Jupiter: origin(true),
  Europa: origin(true),
  Saturn: origin(true),
  Uranus: origin(true),
  Neptune: origin(true),
  Pluto: origin(true),
  Sedna: origin(true),
  Eris: origin(true),
  // Origin system locations whose nodes award no mastery
  Void: origin(false),
  Lua: origin(false),
  'Kuva Fortress': origin(false),
  Deimos: origin(false),
  Zariman: origin(false),
  Duviri: origin(false),
  Höllvania: origin(false),

  // Tau system
  Fornax: { system: 'tau', grantsMastery: true, rotation: 'tau-alternating-2h' },
  Perita: { system: 'tau', grantsMastery: true },

  // Railjack (no mastery for nodes; mastery comes from intrinsics)
  'Earth Proxima': proxima,
  'Venus Proxima': proxima,
  'Saturn Proxima': proxima,
  'Neptune Proxima': proxima,
  'Pluto Proxima': proxima,
  'Veil Proxima': proxima,

  // Everything else
  'Dark Refractory': { system: 'other', grantsMastery: false },
} as const satisfies Record<string, RegionConfig>

export type RegionName = keyof typeof REGIONS

export const REGION_NAMES = Object.keys(REGIONS) as RegionName[]

const FALLBACK_REGION: RegionConfig = { system: 'other', grantsMastery: false }

/** Look up a region's config. Unknown regions land in "other" with no mastery. */
export function getRegion(name: string): RegionConfig {
  return (REGIONS as Record<string, RegionConfig>)[name] ?? FALLBACK_REGION
}

/** Display order index for a region (unknown regions sort last). */
export function regionOrder(name: string): number {
  const idx = REGION_NAMES.indexOf(name as RegionName)
  return idx === -1 ? REGION_NAMES.length : idx
}

const TWO_HOURS_MS = 2 * 60 * 60 * 1000

/**
 * Tau rotation: one planet's missions alternate between two sets every two
 * hours (starting at even UTC hours). Only one set awards mastery, and it's
 * the one live during 00–02, 04–06, 08–10… UTC.
 */
export function tauMasteryWindow(now: Date): { active: boolean; msRemaining: number } {
  const ms = now.getTime()
  const block = Math.floor(ms / TWO_HOURS_MS)
  return {
    active: block % 2 === 0,
    msRemaining: (block + 1) * TWO_HOURS_MS - ms,
  }
}
