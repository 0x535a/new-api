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
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { beforeEach, expect, test, vi } from 'vitest'

import { toIntlLocale } from '@/i18n/languages'
import en from '@/i18n/locales/en.json'
import fr from '@/i18n/locales/fr.json'
import ja from '@/i18n/locales/ja.json'
import ru from '@/i18n/locales/ru.json'
import viLocale from '@/i18n/locales/vi.json'
import zhTW from '@/i18n/locales/zh-TW.json'
import zh from '@/i18n/locales/zh.json'
import { useDashboardPreferencesStore } from '@/stores/dashboard-preferences-store'

import { ConsumptionDistributionChart } from '../consumption-distribution-chart'

// Canvas rendering is a browser boundary; keep the real aggregation and controls.
vi.mock('@visactor/react-vchart', () => ({
  VChart: (props: { spec: { type: string; data: unknown } }) => (
    <output data-testid='chart'>{JSON.stringify(props.spec)}</output>
  ),
}))
vi.mock('@visactor/vchart', () => ({
  ThemeManager: { setCurrentTheme: () => {} },
}))

const data = [
  {
    created_at: 1794614400,
    model_name: 'model-a',
    quota: 500000,
    token_used: 1310,
  },
]

beforeEach(async () => {
  i18next.options.nsSeparator = false
  i18next.options.keySeparator = false
  localStorage.clear()
  useDashboardPreferencesStore.setState({ consumptionMetric: 'quota' })
  for (const [language, resource] of Object.entries({
    en,
    zhCN: zh,
    zhTW,
    fr,
    ja,
    ru,
    vi: viLocale,
  })) {
    i18next.addResourceBundle(
      language,
      'translation',
      resource.translation,
      true,
      true
    )
  }
  await i18next.changeLanguage('en')
})

test('switching metrics updates the chart, total, explanation and pressed state, and survives remount', async () => {
  const user = userEvent.setup()
  const view = render(<ConsumptionDistributionChart data={data} />)
  expect(screen.getByRole('button', { name: 'Amount' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  expect(screen.getByText(/Total:.*\$1.00/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Actual token usage' }))
  expect(
    screen.getByRole('button', { name: 'Actual token usage' })
  ).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText(/Total:.*1,310/)).toBeInTheDocument()
  expect(screen.getByText(/Token usage sums logged input/)).toBeVisible()
  await waitFor(() =>
    expect(screen.getByTestId('chart')).toHaveTextContent('"Usage":1310')
  )
  await user.click(screen.getByRole('button', { name: 'Area Chart' }))
  expect(screen.getByTestId('chart')).toHaveTextContent('"type":"area"')
  expect(screen.getByTestId('chart')).toHaveTextContent('"Usage":1310')
  view.unmount()
  render(<ConsumptionDistributionChart data={data} />)
  expect(
    screen.getByRole('button', { name: 'Actual token usage' })
  ).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: 'Amount' }))
  expect(
    screen.queryByText(/Token usage sums logged input/)
  ).not.toBeInTheDocument()
  expect(screen.getByText(/Total:.*\$1.00/)).toBeInTheDocument()
})

test('metric controls support keyboard selection and keep one metric selected', async () => {
  const user = userEvent.setup()
  render(<ConsumptionDistributionChart data={data} />)
  screen.getByRole('button', { name: 'Amount' }).focus()
  await user.keyboard('{ArrowRight}{Enter}')
  expect(
    screen.getByRole('button', { name: 'Actual token usage' })
  ).toHaveAttribute('aria-pressed', 'true')
  await user.keyboard('{Enter}')
  expect(
    screen.getByRole('button', { name: 'Actual token usage' })
  ).toHaveAttribute('aria-pressed', 'true')
})

test('loading and empty token data display zero rather than quota', async () => {
  useDashboardPreferencesStore.getState().setConsumptionMetric('tokens')
  const view = render(<ConsumptionDistributionChart data={data} loading />)
  expect(screen.getByText(/Total:.*0/)).toBeInTheDocument()
  view.rerender(<ConsumptionDistributionChart data={[]} />)
  expect(screen.getByText(/Total:.*0/)).toBeInTheDocument()
  await waitFor(() =>
    expect(screen.getByTestId('chart')).not.toHaveTextContent('"Usage":1310')
  )
})

test('switching among all seven languages translates controls and explanation and reformats tokens', async () => {
  useDashboardPreferencesStore.getState().setConsumptionMetric('tokens')
  render(<ConsumptionDistributionChart data={data} />)
  for (const [language, resource] of Object.entries({
    en,
    zhCN: zh,
    zhTW,
    fr,
    ja,
    ru,
    vi: viLocale,
  })) {
    await act(() => i18next.changeLanguage(language))
    expect(
      screen.getByRole('button', {
        name: resource.translation['Actual token usage'],
      })
    ).toHaveAttribute('aria-pressed', 'true')
    const explanation = Object.entries(resource.translation).find(([key]) =>
      key.startsWith('Token usage sums logged input')
    )?.[1]
    expect(explanation).toBeTruthy()
    if (!explanation) throw new Error('Missing usage explanation translation')
    expect(screen.getByText(explanation)).toBeVisible()
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === 'SPAN' &&
          element.textContent ===
            `${resource.translation['Total:']} ${new Intl.NumberFormat(toIntlLocale(language)).format(1310)}`
      )
    ).toBeInTheDocument()
  }
})
