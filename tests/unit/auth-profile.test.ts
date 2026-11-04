import { expect, test } from 'vitest'
import { checkFirstName, isProfileComplete } from '@/lib/auth/profile'

test('a profile is finished only with a first name and the age tick', () => {
  expect(isProfileComplete(null)).toBe(false)
  expect(isProfileComplete({ first_name: null, age_ok_at: null })).toBe(false)
  expect(isProfileComplete({ first_name: 'Asha', age_ok_at: null })).toBe(false)
  expect(isProfileComplete({ first_name: null, age_ok_at: '2026-11-04T10:00:00Z' })).toBe(false)
  expect(isProfileComplete({ first_name: 'Asha', age_ok_at: '2026-11-04T10:00:00Z' })).toBe(true)
})

test('first names are trimmed and limited to 30 characters', () => {
  expect(checkFirstName('  Asha  ')).toEqual({ ok: true, value: 'Asha' })
  expect(checkFirstName('Mary   Ann')).toEqual({ ok: true, value: 'Mary Ann' })
  expect(checkFirstName('a'.repeat(30))).toEqual({ ok: true, value: 'a'.repeat(30) })
  expect(checkFirstName('a'.repeat(31)).ok).toBe(false)
  expect(checkFirstName('   ')).toEqual({ ok: false, error: 'Add your first name.' })
  expect(checkFirstName(null).ok).toBe(false)
})
