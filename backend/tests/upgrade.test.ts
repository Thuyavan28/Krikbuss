import { test, expect } from 'vitest'
import { initial, advance } from '../src/simulator/engine.ts'
import { defaultXI, validate, profiles, awards } from '../../shared/roster.ts'
import { readFileSync } from 'node:fs'
test('team assignments and 22 unique local WebP assets', () => {
  const lineup = defaultXI()
  expect(lineup).toHaveLength(2)
  for (const t of lineup) {
    expect(t.xi).toHaveLength(11)
    expect(t.captain).not.toBe(t.vice)
    expect(t.xi).toContain(t.keeper)
  }
  expect(Object.values(profiles)).toHaveLength(66)
  const photos = Object.values(profiles)
    .filter((p) => p.portraitUrl)
    .map((p) => readFileSync('../frontend/public' + p.portraitUrl))
  for (const f of photos) expect(f.subarray(8, 12).toString()).toBe('WEBP')
  expect(new Set(photos.map((f) => f.toString('base64'))).size).toBe(22)
  lineup[0].vice = lineup[0].captain
  expect(() => validate(lineup)).toThrow()
})
test('directions, lengths, bowling outcomes and milestones are measured once', () => {
  let m = initial()
  for (const o of ['nb', 'wd', 'lb', 'b', 0, 1, 2, 3, 4, 6, 'W'] as const) {
    const { ball: b, match } = advance(m, o, () => 0.48)
    expect(b.pitch?.speed).toBeGreaterThan(60)
    if (typeof o !== 'number') expect(b.shot).toBeUndefined()
    else {
      const s = b.shot!
      expect(Math.hypot(s.endpointX, s.endpointY)).toBeCloseTo(s.distance, 0)
      if (o === 4) expect(s.distance).toBe(70)
      else if (o === 6) expect(s.distance).toBeGreaterThan(70)
      else expect(s.distance).toBeLessThan(70)
      expect(s.battingHand).toBe(profiles[b.batter].battingStyle)
    }
    m = match
  }
  const start = initial()
  start.players[0][0].runs = 49
  const { ball, match } = advance(start, 4)
  expect(ball.milestones?.[0]).toContain('Half-century')
  expect(awards(match).player.runs).toBe(53)
})
