// Phase 11: report reasons, the founder email for every report (A1, A2, A6,
// M2) and the "delete" confirmation (P3). Pure; the database rules are in
// tests/db/safety-rls.test.ts.
import { describe, expect, test } from 'vitest'
import { FOOTER_LINE } from '@/lib/alerts/digest'
import { founderReportEmail, type ReportForFounder } from '@/lib/safety/founder-email'
import {
  AUTO_HIDE_REPORTS,
  REPORT_REASONS,
  cleanNote,
  deleteConfirmed,
  isReportReason,
  isReportTarget,
  isUrgent,
  reasonLabel,
} from '@/lib/safety/rules'

const SITE = 'https://wapas.example'
const base: ReportForFounder = {
  reportId: '00000000-0000-4000-8000-000000000001',
  target: 'post',
  reason: 'fake_post',
  note: null,
  shortId: 'abcd2345',
  postHidden: false,
  postReports: 1,
  messageBody: null,
  earlierScamReports: 0,
}

describe('report reasons (A1)', () => {
  test('are the five from the rules, in order', () => {
    expect(REPORT_REASONS.map((r) => r.label)).toEqual([
      'Fake post',
      'Personal data in photo',
      'Abusive',
      'Scam / asking for money',
      'Other',
    ])
  })
  test('anything else is refused', () => {
    expect(isReportReason('abusive')).toBe(true)
    expect(isReportReason('theft')).toBe(false)
    expect(isReportReason(undefined)).toBe(false)
    expect(isReportTarget('message')).toBe(true)
    expect(isReportTarget('profile')).toBe(false)
  })
  test('labels fall back to the raw value', () => {
    expect(reasonLabel('scam')).toBe('Scam / asking for money')
    expect(reasonLabel('odd')).toBe('odd')
  })
  test('a post hides itself at 3 reports (A2)', () => {
    expect(AUTO_HIDE_REPORTS).toBe(3)
  })
})

describe('cleanNote', () => {
  test('trims, keeps inner newlines, and an empty note is null', () => {
    expect(cleanNote('  hello\r\nthere  ')).toBe('hello\nthere')
    expect(cleanNote('   ')).toBeNull()
    expect(cleanNote(42)).toBeNull()
  })
})

describe('isUrgent (A6)', () => {
  test('only an abusive message', () => {
    expect(isUrgent('message', 'abusive')).toBe(true)
    expect(isUrgent('post', 'abusive')).toBe(false)
    expect(isUrgent('message', 'scam')).toBe(false)
  })
})

describe('founderReportEmail', () => {
  test('subject has the reason and a link to the item', () => {
    const email = founderReportEmail('founder@example.test', SITE, base)
    expect(email.to).toBe('founder@example.test')
    expect(email.subject).toContain('Fake post')
    expect(email.subject).toContain(`${SITE}/item/abcd2345`)
    expect(email.subject).not.toContain('URGENT')
    expect(email.text).toContain('This post has 1 report. It hides itself at 3.')
    expect(email.text).toContain(FOOTER_LINE)
  })

  test('says when the post is now hidden', () => {
    const email = founderReportEmail('f@example.test', SITE, { ...base, postHidden: true, postReports: 3 })
    expect(email.text).toContain('now has 3 reports and is hidden')
  })

  test('an abusive message is marked URGENT and carries the message text', () => {
    const email = founderReportEmail('f@example.test', SITE, {
      ...base,
      target: 'message',
      reason: 'abusive',
      messageBody: 'you <b>idiot</b>',
    })
    expect(email.subject.startsWith('URGENT: remove within 24 hours.')).toBe(true)
    expect(email.text).toContain('"you <b>idiot</b>"')
    // Escaped in the HTML version.
    expect(email.html).toContain('you &lt;b&gt;idiot&lt;/b&gt;')
    expect(email.html).not.toContain('<b>idiot</b>')
  })

  test('a money report states the rule and the count of earlier ones (M2)', () => {
    const first = founderReportEmail('f@example.test', SITE, { ...base, reason: 'scam', target: 'person' })
    expect(first.text).toContain('first time a warning, second time a ban')
    expect(first.text).toContain('Earlier money reports about this person: 0.')
    const second = founderReportEmail('f@example.test', SITE, { ...base, reason: 'scam', earlierScamReports: 1 })
    expect(second.text).toContain('Earlier money reports about this person: 1.')
  })

  test('the reporter note is included and escaped', () => {
    const email = founderReportEmail('f@example.test', SITE, { ...base, note: 'Same photo as <script>' })
    expect(email.text).toContain('Their note: "Same photo as <script>"')
    expect(email.html).not.toContain('<script>')
  })

  test('without a post link it points at the home page', () => {
    const email = founderReportEmail('f@example.test', SITE, { ...base, shortId: null })
    expect(email.subject).toContain(`${SITE}/`)
  })
})

describe('deleteConfirmed (P3)', () => {
  test('needs the word "delete", any case, spaces at the ends ignored', () => {
    expect(deleteConfirmed('delete')).toBe(true)
    expect(deleteConfirmed(' DELETE ')).toBe(true)
    expect(deleteConfirmed('delet')).toBe(false)
    expect(deleteConfirmed('')).toBe(false)
    expect(deleteConfirmed(null)).toBe(false)
  })
})
