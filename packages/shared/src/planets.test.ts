import { describe, it, expect } from 'vitest'
import {
  REGIONS,
  REGION_NAMES,
  STAR_CHART_SYSTEMS,
  getRegion,
  regionOrder,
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
