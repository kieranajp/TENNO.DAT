import { test, expect } from '@playwright/test'
import {
  mockAuthUser,
  mockMasterySummary,
  mockSettings,
  mockStarChartProgress,
} from './fixtures/mock-data'

/**
 * E2E interaction tests for the Star Chart page.
 *
 * These tests verify user interactions like filtering by completion status
 * and toggling Steel Path mode.
 */

test.beforeEach(async ({ page }) => {
  // Freeze time for consistent behavior
  await page.clock.install({ time: new Date('2025-01-15T12:00:00') })

  // Mock auth endpoint
  await page.route('**/auth/me', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: mockAuthUser }),
    })
  })

  // Mock mastery summary endpoint
  await page.route('**/mastery/summary', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(mockMasterySummary),
    })
  })

  // Mock settings endpoint
  await page.route('**/sync/settings', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(mockSettings),
    })
  })

  // Mock star chart endpoint with different data for normal vs steel path
  await page.route('**/starchart/nodes*', async (route) => {
    const url = route.request().url()
    const isSteelPath = url.includes('steelPath=true')

    // For steel path: halve completions, and Railjack comes back empty
    const steelPathProgress = {
      ...mockStarChartProgress,
      systems: mockStarChartProgress.systems.map(system => {
        if (!system.hasSteelPath) return { ...system, completed: 0, total: 0, planets: [] }
        return {
          ...system,
          planets: system.planets.map(planet => ({
            ...planet,
            completed: Math.floor(planet.completed * 0.5),
            xpEarned: Math.floor(planet.xpEarned * 0.5),
            nodes: planet.nodes.map((node, i) => ({
              ...node,
              completed: i % 2 === 0, // Alternate completion for variety
            })),
          })),
        }
      }),
      summary: {
        completedNodes: 15,
        totalNodes: 45,
        completedXP: 1500,
        totalXP: 4500,
      },
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(isSteelPath ? steelPathProgress : mockStarChartProgress),
    })
  })

  // Mock external images
  await page.route('https://cdn.warframestat.us/**', async (route) => {
    const transparentPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    )
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: transparentPng,
    })
  })

  await page.route('https://wiki.warframe.com/**', async (route) => {
    const transparentPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    )
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: transparentPng,
    })
  })
})

test.describe('Star Chart Page - Filter Tabs', () => {
  test('shows all planets by default', async ({ page }) => {
    await page.goto('/starchart', { waitUntil: 'networkidle' })

    const allTab = page.locator('.filter-tab', { hasText: 'ALL' })
    await expect(allTab).toHaveClass(/active/)
  })

  test('filters to incomplete planets', async ({ page }) => {
    await page.goto('/starchart', { waitUntil: 'networkidle' })

    const incompleteTab = page.locator('.filter-tab', { hasText: 'INCOMPLETE' })
    await incompleteTab.click()

    await expect(incompleteTab).toHaveClass(/active/)
  })

  test('filters to completed planets', async ({ page }) => {
    await page.goto('/starchart', { waitUntil: 'networkidle' })

    // Use exact text to avoid matching "INCOMPLETE"
    const completedTab = page.locator('.filter-tab').filter({ hasText: /^COMPLETED$/ })
    await completedTab.click()

    await expect(completedTab).toHaveClass(/active/)
  })
})

test.describe('Star Chart Page - Steel Path Toggle', () => {
  test('shows normal mode by default', async ({ page }) => {
    await page.goto('/starchart', { waitUntil: 'networkidle' })

    // Steel Path toggle should not be active
    const steelPathToggle = page.locator('.steel-path-toggle, [data-testid="steel-path-toggle"]')
    if (await steelPathToggle.isVisible()) {
      await expect(steelPathToggle).not.toHaveClass(/active/)
    }
  })

  test('toggles to Steel Path mode', async ({ page }) => {
    await page.goto('/starchart', { waitUntil: 'networkidle' })

    // Find and click Steel Path toggle
    const steelPathToggle = page.locator('button, label').filter({ hasText: /steel path/i })
    if (await steelPathToggle.isVisible()) {
      await steelPathToggle.click()

      // Wait for data to reload
      await page.waitForTimeout(500)
    }
  })
})

test.describe('Star Chart Page - Planet Cards', () => {
  test('displays planet progress cards', async ({ page }) => {
    await page.goto('/starchart', { waitUntil: 'networkidle' })

    // Should show Earth planet card (text is uppercase)
    const earthCard = page.locator('.planet-card', { hasText: 'EARTH' })
    await expect(earthCard).toBeVisible()
  })

  test('shows completion percentage', async ({ page }) => {
    await page.goto('/starchart', { waitUntil: 'networkidle' })

    // Earth is 100% complete (15/15) - check progress text
    const earthCard = page.locator('.planet-card', { hasText: 'EARTH' })
    const progressText = earthCard.locator('.progress-text')
    await expect(progressText).toContainText('15/15')
  })
})

test.describe('Star Chart Page - Summary Stats', () => {
  test('displays total progress', async ({ page }) => {
    await page.goto('/starchart', { waitUntil: 'networkidle' })

    // Summary shows mastery-bearing totals across all systems
    const summaryStats = page.locator('.summary-stats')
    await expect(summaryStats).toBeVisible()
    await expect(summaryStats).toContainText('3,650')
    await expect(summaryStats).toContainText('6,500')
    await expect(summaryStats).toContainText('36')
    await expect(summaryStats).toContainText('57')
  })
})

test.describe('Star Chart Page - Systems', () => {
  const systemTab = (page: import('@playwright/test').Page, id: string) =>
    page.locator(`.system-tab[data-system="${id}"]`)

  test('defaults to the Origin system', async ({ page }) => {
    await page.goto('/starchart', { waitUntil: 'networkidle' })

    await expect(systemTab(page, 'origin')).toHaveClass(/active/)
    await expect(page.locator('.planet-card', { hasText: 'EARTH' })).toBeVisible()
    await expect(page.locator('.planet-card', { hasText: 'FORNAX' })).toHaveCount(0)
  })

  test('shows per-system counts on the tabs', async ({ page }) => {
    await page.goto('/starchart', { waitUntil: 'networkidle' })

    await expect(systemTab(page, 'tau')).toContainText('1/12')
  })

  test('switching system updates the URL and planets', async ({ page }) => {
    await page.goto('/starchart', { waitUntil: 'networkidle' })

    await systemTab(page, 'tau').click()

    await expect(page).toHaveURL(/system=tau/)
    await expect(page.locator('.planet-card', { hasText: 'FORNAX' })).toBeVisible()
    await expect(page.locator('.planet-card', { hasText: 'PERITA' })).toBeVisible()
    await expect(page.locator('.planet-card', { hasText: 'EARTH' })).toHaveCount(0)
  })

  test('restores the system from the URL', async ({ page }) => {
    await page.goto('/starchart?system=other', { waitUntil: 'networkidle' })

    await expect(systemTab(page, 'other')).toHaveClass(/active/)
    await expect(page.locator('.planet-card', { hasText: 'DARK REFRACTORY' })).toBeVisible()
  })

  test('keeps Railjack separate from the star chart', async ({ page }) => {
    await page.goto('/starchart?system=proxima', { waitUntil: 'networkidle' })

    await expect(page.locator('.planet-card', { hasText: 'SATURN PROXIMA' })).toBeVisible()
    await expect(page.locator('.planet-card', { hasText: 'EARTH' })).toHaveCount(0)
  })
})

test.describe('Star Chart Page - Zero mastery regions', () => {
  test('sinks no-mastery planets below a divider with a NO MR badge', async ({ page }) => {
    await page.goto('/starchart', { waitUntil: 'networkidle' })

    const divider = page.locator('.no-mastery-divider')
    await expect(divider).toBeVisible()

    const lua = page.locator('.planet-card', { hasText: 'LUA' })
    await expect(lua.locator('.no-mr-badge')).toBeVisible()

    // Lua renders after the divider, Earth before it
    const order = await page.locator('.planets-list > *').evaluateAll(els =>
      els.map(el => (el.classList.contains('no-mastery-divider') ? 'DIVIDER' : el.querySelector('.planet-name')?.textContent))
    )
    expect(order.indexOf('EARTH')).toBeLessThan(order.indexOf('DIVIDER'))
    expect(order.indexOf('LUA')).toBeGreaterThan(order.indexOf('DIVIDER'))
  })

  test('mastery only hides zero-XP planets', async ({ page }) => {
    await page.goto('/starchart', { waitUntil: 'networkidle' })

    await page.locator('label', { hasText: 'MASTERY ONLY' }).click()

    await expect(page.locator('.planet-card', { hasText: 'LUA' })).toHaveCount(0)
    await expect(page.locator('.no-mastery-divider')).toHaveCount(0)
    await expect(page.locator('.planet-card', { hasText: 'EARTH' })).toBeVisible()
  })
})

test.describe('Star Chart Page - Steel Path availability', () => {
  test('disables the Steel Path toggle on Proxima', async ({ page }) => {
    await page.goto('/starchart?system=proxima', { waitUntil: 'networkidle' })

    await expect(page.getByLabel('Toggle Steel Path')).toBeDisabled()
  })

  test('explains Railjack has no Steel Path when switching with it on', async ({ page }) => {
    await page.goto('/starchart', { waitUntil: 'networkidle' })

    await page.getByLabel('Toggle Steel Path').click()
    await expect(page.locator('.planet-card').first()).toBeVisible()
    await page.locator('.system-tab[data-system="proxima"]').click()

    await expect(page.locator('.empty-state')).toContainText('RAILJACK HAS NO STEEL PATH')
  })
})

test.describe('Star Chart Page - Tau rotation', () => {
  test('shows the active mastery window with time left', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2025-01-15T12:30:00Z'))
    await page.goto('/starchart?system=tau', { waitUntil: 'networkidle' })

    const strip = page.locator('.planet-card', { hasText: 'FORNAX' }).locator('.rotation-strip')
    await expect(strip).toHaveClass(/active/)
    await expect(strip).toContainText('MASTERY SET ACTIVE · 1h 30m left')
  })

  test('counts down to the next mastery window', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2025-01-15T14:15:00Z'))
    await page.goto('/starchart?system=tau', { waitUntil: 'networkidle' })

    const strip = page.locator('.planet-card', { hasText: 'FORNAX' }).locator('.rotation-strip')
    await expect(strip).not.toHaveClass(/active/)
    await expect(strip).toContainText('Mastery set in 1h 45m')
  })

  test('only shows the rotation on the rotating planet', async ({ page }) => {
    await page.goto('/starchart?system=tau', { waitUntil: 'networkidle' })

    await expect(page.locator('.planet-card', { hasText: 'PERITA' }).locator('.rotation-strip')).toHaveCount(0)
  })
})
