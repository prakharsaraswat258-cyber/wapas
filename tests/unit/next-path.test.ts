import { expect, test } from 'vitest'
import { safeNextPath } from '@/lib/auth/next-path'

test('keeps relative paths with their query and hash', () => {
  expect(safeNextPath('/item/abc23456')).toBe('/item/abc23456')
  expect(safeNextPath('/?block=block-34&category=keys')).toBe('/?block=block-34&category=keys')
  expect(safeNextPath('/me#claims')).toBe('/me#claims')
})

test('rejects absolute URLs', () => {
  expect(safeNextPath('https://evil.example/steal')).toBe('/')
  expect(safeNextPath('http://localhost:3000/me')).toBe('/')
  expect(safeNextPath('javascript:alert(1)')).toBe('/')
  expect(safeNextPath('data:text/html,hi')).toBe('/')
})

test('rejects protocol-relative and backslash tricks', () => {
  expect(safeNextPath('//evil.example')).toBe('/')
  expect(safeNextPath('/\\evil.example')).toBe('/')
  expect(safeNextPath('/\t/evil.example')).toBe('/')
  expect(safeNextPath('/\n/evil.example')).toBe('/')
})

test('rejects paths that only become protocol-relative after normalising', () => {
  expect(safeNextPath('/.//evil.example')).toBe('/')
  expect(safeNextPath('/a/..//evil.example')).toBe('/')
  expect(safeNextPath('/%2e//evil.example')).toBe('/')
  expect(safeNextPath('/./evil.example')).toBe('/evil.example')
})

test('falls back when next is missing or not a path', () => {
  expect(safeNextPath(null)).toBe('/')
  expect(safeNextPath(undefined)).toBe('/')
  expect(safeNextPath('')).toBe('/')
  expect(safeNextPath('me')).toBe('/')
  expect(safeNextPath('evil.example', '/me')).toBe('/me')
})

test('normalises dot segments without leaving the site', () => {
  expect(safeNextPath('/a/../../evil')).toBe('/evil')
})
