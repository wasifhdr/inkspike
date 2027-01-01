import { describe, expect, it } from 'vitest'
import { formatExactDate, formatShortDate } from '../src/lib/date'
import { computeWordDiff, countXCharacters } from '../src/lib/diff'
import { hashPassword, sha256Hex, timingSafeEqual, verifyPassword } from '../worker/crypto'
import { MCP_RESOURCES, MCP_TOOLS } from '../worker/mcp'

describe('crypto helpers', () => {
  it('hashes and verifies passwords with unique salts', async () => {
    const a = await hashPassword('s3cret-inkspike')
    const b = await hashPassword('s3cret-inkspike')
    expect(a.salt).not.toBe(b.salt)
    expect(a.hash).not.toBe(b.hash)
    expect(await verifyPassword('s3cret-inkspike', a.hash, a.salt)).toBe(true)
    expect(await verifyPassword('wrong-pass', a.hash, a.salt)).toBe(false)
  })

  it('produces deterministic SHA-256 hex digests and constant-time equality', async () => {
    const d1 = await sha256Hex('inks_token_123')
    const d2 = await sha256Hex('inks_token_123')
    expect(d1).toBe(d2)
    expect(d1).toHaveLength(64)
    expect(timingSafeEqual(d1, d2)).toBe(true)
    expect(timingSafeEqual(d1, `${d1.slice(0, -1)}0`)).toBe(false)
  })
})

describe('word diff & X character counter', () => {
  it('computes clean add/remove/same word diffs', () => {
    const tokens = computeWordDiff('Hooks fail open under CPU load.', 'Safety hooks fail open under heavy CPU load.')
    expect(tokens.some((t) => t.kind === 'add' && t.text.includes('Safety'))).toBe(true)
    expect(tokens.some((t) => t.kind === 'add' && t.text.includes('heavy'))).toBe(true)
    expect(tokens.some((t) => t.kind === 'same' && t.text.includes('fail open under'))).toBe(true)
  })

  it('classifies standard vs long X posts accurately', () => {
    expect(countXCharacters('Short punchy post.')).toEqual({
      chars: 18,
      words: 3,
      tier: 'standard',
    })
    const longText = 'word '.repeat(70).trim()
    const stats = countXCharacters(longText)
    expect(stats.words).toBe(70)
    expect(stats.tier).toBe('long')
  })
})

describe('timestamp formatting', () => {
  it('formats exact and short 12-hour timestamps predictably', () => {
    const formatted = formatExactDate('2027-01-01T15:45:00.000Z', 'UTC')
    expect(formatted).toContain('2027')
    expect(formatted).toContain('3:45')
    expect(formatted).toContain('PM')
    expect(formatShortDate('2027-01-01T15:45:00.000Z', 'UTC')).toContain('3:45')
  })
})

describe('MCP tool & resource catalog', () => {
  it('exposes all 9 required MCP tools and 3 resources', () => {
    const names = MCP_TOOLS.map((t) => t.name)
    expect(names).toEqual([
      'list_drafts',
      'get_draft',
      'create_draft',
      'batch_create_drafts',
      'update_draft',
      'set_reaction',
      'delete_draft',
      'get_feedback_summary',
      'list_sources',
    ])
    expect(MCP_RESOURCES.map((r) => r.uri)).toEqual([
      'inkspike://feedback/summary',
      'inkspike://drafts/super-liked',
      'inkspike://drafts/unrated',
    ])
  })
})
