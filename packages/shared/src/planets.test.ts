import { describe, it, expect } from 'vitest'
import {
  REGIONS,
  REGION_NAMES,
  STAR_CHART_SYSTEMS,
  getRegion,
  regionOrder,
  tauMasteryWindow,
} from './planets'

describe('REGIONS', () => {
  it('every system has at least one region', () => {
    for (const system of STAR_CHART_SYSTEMS) {
      const regions = Object.values(REGIONS).filter(r => r.system === system.id)
      expect(regions.length, system.id).toBeGreaterThan(0)
    }
  })

  it('Proxima regions never grant mastery', () => {
    for (const [name, region] of Object.entries(REGIONS)) {
      if (region.system === 'proxima') expect(region.grantsMastery, name).toBe(false)
    }
  })

  it('places Tau planets in the tau system', () => {
    expect(getRegion('Fornax')).toMatchObject({ system: 'tau', grantsMastery: true })
    expect(getRegion('Perita')).toMatchObject({ system: 'tau', grantsMastery: true })
  })

  it('keeps Dark Refractory out of the origin system', () => {
    expect(getRegion('Dark Refractory')).toMatchObject({ system: 'other', grantsMastery: false })
  })
})

describe('getRegion', () => {
  it('falls back to a no-mastery "other" region for unknown names', () => {
    expect(getRegion('Somewhere New')).toEqual({ system: 'other', grantsMastery: false })
  })
})

describe('regionOrder', () => {
  it('follows REGIONS insertion order', () => {
    expect(regionOrder('Earth')).toBe(0)
    expect(regionOrder('Venus')).toBeLessThan(regionOrder('Mercury'))
  })

  it('sorts unknown regions last', () => {
    expect(regionOrder('Nowhere')).toBe(REGION_NAMES.length)
  })
})

describe('tauMasteryWindow', () => {
  const at = (iso: string) => tauMasteryWindow(new Date(iso))

  it('is active from 00:00 to 02:00 UTC', () => {
    expect(at('2026-12-20T00:00:00Z')).toEqual({ active: true, msRemaining: 2 * 3600_000 })
    expect(at('2026-12-20T01:59:00Z')).toEqual({ active: true, msRemaining: 60_000 })
  })

  it('is inactive from 02:00 to 04:00 UTC', () => {
    expect(at('2026-12-20T02:00:00Z')).toEqual({ active: false, msRemaining: 2 * 3600_000 })
    expect(at('2026-12-20T03:59:00Z')).toEqual({ active: false, msRemaining: 60_000 })
  })

  it('is active again from 04:00 UTC', () => {
    expect(at('2026-12-20T04:00:00Z').active).toBe(true)
  })

  it('alternates across midnight', () => {
    expect(at('2026-12-20T23:30:00Z')).toEqual({ active: false, msRemaining: 30 * 60_000 })
    expect(at('2026-12-21T00:30:00Z').active).toBe(true)
  })

  it('ignores the local timezone of the Date', () => {
    // 01:00 local looks "active" but is 22:00 UTC the previous day
    expect(at('2026-12-20T01:00:00+03:00').active).toBe(false)
  })
})
