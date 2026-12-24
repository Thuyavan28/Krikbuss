import { test, expect } from 'vitest'
import { advance, initial } from '../src/simulator/engine.ts'
import { current, rate, upcoming } from '../../shared/model.ts'
test('extras, free hit, strike, runs', () => {
  let m = initial()
  for (const o of ['wd', 'nb', 'W', 'b', 1, 4, 0, 0] as const) m = advance(m, o).match
  expect(current(m)).toMatchObject({ legal: 6, striker: 1, wickets: 0, runs: 8, attempts: 0 })
  expect(m.players[1][6].conceded).toBe(7)
  expect(rate(8, 6)).toBe('8.00')
  expect(upcoming(advance(m, 'wd').match)).toBe(3)
})
test('chase, tie, ten wickets and continuity', () => {
  let m = initial()
  for (let k = 0; k < 10; k++) m = advance(m, 'W').match
  expect(m.target).toBe(1)
  const won = advance(m, 1).match
  expect(won.result).toContain('won')
  expect(advance(won, 0).match).toMatchObject({ seq: 12, cycleId: 2 })
  for (let k = 0; k < 120; k++) m = advance(m, 0).match
  expect(m.result).toBe('Match tied')
})
test('seeded cycles conserve runs', () => {
  let m = initial(),
    x = 15
  for (let k = 0; k < 1200; k++) {
    m = advance(m, undefined, () => (x = (x * 16807) % 2147483647) / 2147483647).match
    const i = current(m)
    expect(i.runs).toBe(
      m.players[i.team].reduce((s, p) => s + p.runs, 0) +
        Object.values(i.extras).reduce((s, n) => s + n, 0),
    )
    expect(m.seq).toBe(k + 1)
  }
})
