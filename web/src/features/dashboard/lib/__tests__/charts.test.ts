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
import { describe, expect, test } from 'vitest'

import type { QuotaDataItem } from '@/features/dashboard/types'
import { toIntlLocale } from '@/i18n/languages'
import type { TimeGranularity } from '@/lib/time'

import { processChartData, processUserChartData } from '../charts'

const cases: Array<{
  granularity: TimeGranularity
  start: string
  interval: number
  labels: string[]
}> = [
  {
    granularity: 'hour',
    start: '2025-12-31T20:00:00',
    interval: 3600,
    labels: [
      '12-31 20:00',
      '12-31 21:00',
      '12-31 22:00',
      '12-31 23:00',
      '01-01 00:00',
      '01-01 01:00',
      '01-01 02:00',
      '01-01 03:00',
    ],
  },
  {
    granularity: 'day',
    start: '2025-12-27T12:00:00',
    interval: 86400,
    labels: [
      '12-27',
      '12-28',
      '12-29',
      '12-30',
      '12-31',
      '01-01',
      '01-02',
      '01-03',
    ],
  },
  {
    granularity: 'week',
    start: '2025-11-29T12:00:00',
    interval: 604800,
    labels: [
      '11-29 - 12-05',
      '12-06 - 12-12',
      '12-13 - 12-19',
      '12-20 - 12-26',
      '12-27 - 01-02',
      '01-03 - 01-09',
      '01-10 - 01-16',
      '01-17 - 01-23',
    ],
  },
]

function unorderedUsage(start: string, interval: number): QuotaDataItem[] {
  const first = new Date(start).getTime() / 1000
  const rows = Array.from({ length: 8 }, (_, i) => ({
    created_at: first + i * interval,
    model_name: 'model-a',
    username: 'alice',
    quota: (i + 1) * 500000,
    count: i + 1,
  }))
  // Same hour, or a second hourly record within the same day/week label.
  const duplicate = {
    ...rows[0],
    created_at: first + (interval === 3600 ? 0 : 3600),
    quota: 5000000,
    count: 10,
  }
  return [
    rows[7],
    rows[2],
    duplicate,
    rows[5],
    rows[0],
    rows[6],
    rows[1],
    rows[4],
    rows[3],
  ]
}

describe.each(cases)('dashboard $granularity chart chronology', (scenario) => {
  test('orders model buckets across New Year while aggregating repeated labels', () => {
    const data = unorderedUsage(scenario.start, scenario.interval)
    const original = structuredClone(data)
    const result = processChartData(data, scenario.granularity)

    for (const key of ['spec_line', 'spec_area', 'spec_model_line'] as const) {
      const values: Array<{ Time: string; rawQuota: number; Count: number }> =
        result[key].data[0].values
      expect(values.map((row) => row.Time)).toEqual(scenario.labels)
      expect(
        values.map((row) =>
          key === 'spec_model_line' ? row.Count : row.rawQuota / 500000
        )
      ).toEqual([11, 2, 3, 4, 5, 6, 7, 8])
    }
    expect(data).toEqual(original)
  })

  test('orders user buckets across New Year while aggregating repeated labels', () => {
    const data = unorderedUsage(scenario.start, scenario.interval)
    const original = structuredClone(data)
    const result = processUserChartData(data, scenario.granularity)
    const values: Array<{ Time: string; rawQuota: number }> =
      result.spec_user_trend.data[0].values

    expect(values.map((row) => row.Time)).toEqual(scenario.labels)
    expect(values.map((row) => row.rawQuota / 500000)).toEqual([
      11, 2, 3, 4, 5, 6, 7, 8,
    ])
    expect(data).toEqual(original)
  })

  test('keeps the existing seven padded model buckets in chronological order', () => {
    const data = [unorderedUsage(scenario.start, scenario.interval)[0]]
    const result = processChartData(data, scenario.granularity)

    for (const key of ['spec_line', 'spec_area', 'spec_model_line'] as const) {
      const values: Array<{ Time: string; rawQuota: number; Count: number }> =
        result[key].data[0].values
      expect(values.map((row) => row.Time)).toEqual(scenario.labels.slice(1))
      expect(
        values.map((row) =>
          key === 'spec_model_line' ? row.Count : row.rawQuota / 500000
        )
      ).toEqual([0, 0, 0, 0, 0, 0, 8])
    }
  })
})

describe('consumption distribution metric', () => {
  const timestamp = new Date('2026-11-14T12:00:00').getTime() / 1000
  const data: QuotaDataItem[] = [
    {
      created_at: timestamp,
      model_name: 'a',
      quota: 500000,
      token_used: 1234,
      cache_read_tokens: 100,
      cache_creation_tokens: 200,
    },
    { created_at: timestamp, model_name: 'a', quota: 500000, token_used: 66 },
    { created_at: timestamp, model_name: 'b', quota: 1000000, token_used: 7 },
    { created_at: timestamp, model_name: 'missing', quota: 9000000 },
    { created_at: timestamp, model_name: 'free', quota: 0, token_used: 3 },
  ]

  test.each(['spec_line', 'spec_area'] as const)(
    '%s uses token_used for values, tooltip and total without adding cache or using quota',
    (key) => {
      const result = processChartData(
        data,
        'day',
        undefined,
        undefined,
        'tokens',
        'en'
      )
      const spec = result[key]
      const rows: Array<{ Model: string; Usage: number; TimeSum: number }> =
        spec.data[0].values.filter((row: { Usage: number }) => row.Usage > 0)
      expect(rows.find((row) => row.Model === 'a')?.Usage).toBe(1300)
      expect(rows.find((row) => row.Model === 'free')?.Usage).toBe(3)
      expect(rows.every((row) => row.TimeSum === 1310)).toBe(true)
      expect(result.totalQuotaDisplay).toBe('1,310')
      const datum = spec.data[0].values.find(
        (row: { Model: string; Usage: number }) =>
          row.Model === 'a' && row.Usage > 0
      )
      expect(spec.tooltip.mark.content[0].value(datum)).toBe('1,300')
      const tooltip = spec.tooltip.dimension.updateContent([
        { key: 'a', value: 1300, datum },
      ])
      expect(tooltip[0]).toEqual({ key: 'Total:', value: '1,310' })
      expect(spec.axes[0].label.formatMethod('1300')).toBe('1,300')
      expect(spec.axes[0].title.text).toBe('Actual token usage')
    }
  )

  test('amount mode keeps legacy conversion and tooltip precision', () => {
    const result = processChartData(data)
    const spec = result.spec_line
    const datum = spec.data[0].values.find(
      (row: { Model: string; Usage: number }) =>
        row.Model === 'a' && row.Usage > 0
    )
    expect(datum.Usage).toBe(2)
    expect(spec.tooltip.mark.content[0].value(datum)).toBe('$2.0000')
    expect(result.totalQuotaDisplay).toBe('$22.00')
    expect(spec.axes).toBeUndefined()
  })

  test('ranks area models and collapses tooltip overflow by tokens instead of amount', () => {
    const many = Array.from({ length: 17 }, (_, i) => ({
      created_at: timestamp,
      model_name: `model-${i}`,
      quota: (17 - i) * 500000,
      token_used: i + 1,
    }))
    const result = processChartData(
      many,
      'day',
      undefined,
      undefined,
      'tokens',
      'en'
    )
    const area: Array<{ Model: string; Usage: number }> =
      result.spec_area.data[0].values.filter(
        (row: { Usage: number }) => row.Usage > 0
      )
    expect(area.find((row) => row.Model === 'Other')?.Usage).toBe(3)
    expect(area.some((row) => row.Model === 'model-16')).toBe(true)
    expect(area.some((row) => row.Model === 'model-0')).toBe(false)
    const bar = result.spec_line
    const items = bar.data[0].values
      .filter((row: { Usage: number }) => row.Usage > 0)
      .map((row: { Model: string; rawValue: number }) => ({
        key: row.Model,
        value: row.rawValue,
        datum: row,
      }))
    const tooltip = bar.tooltip.dimension.updateContent(items)
    expect(tooltip[0].value).toBe('153')
    expect(tooltip.at(-1)).toMatchObject({ key: 'Other', value: '3' })
  })

  test.each([
    { rows: [] },
    { rows: [{ created_at: timestamp, quota: 9000000 }] },
    { rows: [{ created_at: timestamp, quota: 9000000, token_used: 0 }] },
  ])(
    'empty or missing usage remains zero without a monetary fallback',
    ({ rows }) => {
      const result = processChartData(
        rows,
        'day',
        undefined,
        undefined,
        'tokens',
        'en'
      )
      expect(result.totalQuotaDisplay).toBe('0')
      expect(
        result.spec_line.data[0].values.every(
          (row: { Usage: number }) => row.Usage === 0
        )
      ).toBe(true)
    }
  )

  test.each(['zhCN', 'zhTW', 'en', 'fr', 'ja', 'ru', 'vi', 'invalid_locale'])(
    'formats token numbers safely for %s',
    (language) => {
      const locale = toIntlLocale(language)
      const result = processChartData(
        data,
        'day',
        undefined,
        undefined,
        'tokens',
        locale
      )
      expect(result.totalQuotaDisplay).toBe(
        new Intl.NumberFormat(locale).format(1310)
      )
    }
  )
})
