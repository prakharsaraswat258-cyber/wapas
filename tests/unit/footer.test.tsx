import { expect, test } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Footer } from '@/components/shell/Footer'

test('footer shows the independence line and the public page links', () => {
  render(<Footer />)
  expect(
    screen.getByText(
      'Made by an LPU student. Not affiliated with or endorsed by Lovely Professional University.'
    )
  ).toBeDefined()
  for (const name of ['How it works', 'Desks', 'Safety', 'Returners', 'About', 'Privacy', 'Terms']) {
    expect(screen.getByRole('link', { name })).toBeDefined()
  }
})
