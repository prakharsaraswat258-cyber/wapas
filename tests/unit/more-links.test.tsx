import { expect, test } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MoreLinks } from '@/components/shell/MoreLinks'

test('Me ends with the pages about Wapas and the independence line', () => {
  render(<MoreLinks />)
  expect(
    screen.getByText(
      'Made by an LPU student. Not affiliated with or endorsed by Lovely Professional University.'
    )
  ).toBeDefined()
  for (const name of ['How it works', 'Safety', 'Looking for', 'Returners', 'About', 'Privacy', 'Terms']) {
    expect(screen.getByRole('link', { name })).toBeDefined()
  }
})
