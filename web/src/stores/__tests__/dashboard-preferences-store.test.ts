/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { beforeEach, expect, test, vi } from 'vitest'

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
})

test.each(['quota', 'tokens', 'invalid'])(
  'restores a saved %s preference with invalid values falling back to amount',
  async (saved) => {
    localStorage.setItem('dashboard-consumption-metric:v1', saved)
    const { useDashboardPreferencesStore } =
      await import('../dashboard-preferences-store')
    expect(useDashboardPreferencesStore.getState().consumptionMetric).toBe(
      saved === 'tokens' ? 'tokens' : 'quota'
    )
  }
)

test('persists a metric selection across a fresh store initialization', async () => {
  const { useDashboardPreferencesStore } =
    await import('../dashboard-preferences-store')
  expect(useDashboardPreferencesStore.getState().consumptionMetric).toBe(
    'quota'
  )
  useDashboardPreferencesStore.getState().setConsumptionMetric('tokens')
  vi.resetModules()
  const restored = await import('../dashboard-preferences-store')
  expect(
    restored.useDashboardPreferencesStore.getState().consumptionMetric
  ).toBe('tokens')
})

test('blocked storage still allows changing the metric in memory', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('blocked')
  })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full')
  })
  const { useDashboardPreferencesStore } =
    await import('../dashboard-preferences-store')
  expect(useDashboardPreferencesStore.getState().consumptionMetric).toBe(
    'quota'
  )
  expect(() =>
    useDashboardPreferencesStore.getState().setConsumptionMetric('tokens')
  ).not.toThrow()
  expect(useDashboardPreferencesStore.getState().consumptionMetric).toBe(
    'tokens'
  )
})
