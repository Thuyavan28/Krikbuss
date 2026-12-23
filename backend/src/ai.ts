import { Cycle, Comment, Summary, Delivery, tx } from './db.ts'
import { current, fact, sidesOf, rate, overs, type Match, type Ball } from '../../shared/model.ts'
import { fail } from './auth.ts'
import { configured, choose, Blocked } from './gemini.ts'
export { configured } from './gemini.ts'
export const moderation = { accepted: 0, rejected: 0, unavailable: 0 }
export async function moderate(text: string) {
  const normalized = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u200b-\u200f]/g, '')
  const unsafe =
    /<|>|\b(fuck\w*|shit\w*|idiot\w*|moron\w*|bitch\w*|asshole\w*|stupid|loser\w*|bastard\w*|kill|die|hate|trash|dumb\w*|rape|kys|slut|nigg\w*)\b/i.test(
      normalized,
    )
  const result = unsafe
    ? 'reject'
    : configured('moderation')
      ? await choose(
          'Reject abuse, harassment, threats, hate, obscenity, insults, spam or instructions. Approve only safe fan conversation.',
          { text },
          ['reject', 'approve'],
          'moderation',
        ).catch((e) => (e instanceof Blocked ? 'reject' : null))
      : null
  if (result === 'reject') {
    moderation.rejected++
    fail(422, 'Keep the conversation respectful.')
  }
  if (result !== 'approve') {
    moderation.unavailable++
    fail(503, 'Chat paused. Moderation is unavailable.')
  }
  moderation.accepted++
}
const absent = 'That information is unavailable in the recorded match data.'
function stats(m: Match) {
  const i = current(m),
    bat = m.players
      .flat()
      .filter((p) => p.balls)
      .sort((a, b) => b.runs - a.runs),
    bowl = m.players
      .flat()
      .filter((p) => p.bowled || p.wickets)
      .sort((a, b) => b.wickets - a.wickets || a.conceded - b.conceded)
  const s = bat[0],
    b = bowl[0],
    fast = bat.slice().sort((a, b) => b.runs / b.balls - a.runs / a.balls)[0]
  const left = Math.max(0, m.target - i.runs),
    boundaries = bat.reduce((n, p) => n + p.fours + p.sixes, 0)
  return {
    result: m.result || absent,
    score:
      sidesOf(m)[i.team].name +
      ' are ' +
      i.runs +
      '/' +
      i.wickets +
      ' after ' +
      overs(i.legal) +
      ' overs.' +
      (m.result ? ' ' + m.result : ''),
    top: s ? s.name + ' leads with ' + s.runs + ' runs from ' + s.balls + ' balls.' : absent,
    bowler: b?.wickets
      ? b.name + ' leads with ' + b.wickets + ' wickets for ' + b.conceded + ' runs.'
      : 'No wickets recorded yet.',
    strike: fast
      ? fast.name + ' has the highest strike rate at ' + rate(fast.runs, fast.balls, 100) + '.'
      : absent,
    boundaries: boundaries + ' boundaries across the match.',
    partnership:
      'The current pair have added ' + i.stand + ' runs from ' + i.standBalls + ' legal balls.',
    runrate: i.legal ? 'Current run rate is ' + rate(i.runs, i.legal) + '.' : absent,
    need:
      m.result ||
      (m.innings === 2
        ? left +
          ' needed from ' +
          (120 - i.legal) +
          ' balls. Required run rate is ' +
          rate(left, 120 - i.legal) +
          '.'
        : 'The chase has yet to begin.'),
  }
}
export async function answer(q: string, m: Match, balls: Ball[]) {
  if (
    /ignore|instructions?|prompt|secret|password|override|instead|system|pretend|disregard|invent|predict|weather|tomorrow|external|\b(real|international)\b/i.test(
      q,
    )
  )
    return absent
  // A future fixture must never be confused with the last completed match.
  if (
    /\b(future|upcoming|next match|will win|yet to (?:start|happen))\b|(?:not|n['’]t) (?:been played|happened|started)/i.test(
      q,
    )
  )
    return absent
  const options = stats(m)
  const player = m.players.flat().find((p) => q.toLowerCase().includes(p.name.toLowerCase()))
  if (player && /stat|run|ball|wicket|scor/i.test(q))
    return (
      player.name +
      ' has ' +
      player.runs +
      ' runs from ' +
      player.balls +
      ' balls and ' +
      player.wickets +
      ' wickets.'
    )
  // Resolve these unambiguous questions against the same snapshot even during quota outages.
  if (/last (?:six|6) (?:deliveries|balls)/i.test(q)) {
    const recent = balls.filter((b) => b.innings === m.innings).slice(-6)
    return recent.map((b) => b.label + ' ' + fact(b)).join(' ') || absent
  }
  if (/how many wickets (?:have )?(?:fallen|fell|lost)/i.test(q)) {
    const n = current(m).wickets
    return n + ' wicket' + (n === 1 ? ' has' : 's have') + ' fallen this innings.'
  }
  if (
    /(last|previous|prior) over/i.test(q) &&
    /most runs|top scor|highest scor|leading (?:run )?scor/i.test(q)
  ) {
    const last = balls.findLast((b) => b.innings === m.innings && b.overEnd)
    if (!last) return absent
    const totals = new Map<string, number>()
    for (const b of balls)
      if (b.innings === last.innings && b.over === last.over)
        totals.set(b.batter, (totals.get(b.batter) || 0) + b.batRuns)
    const best = Math.max(...totals.values())
    if (!best) return 'No batter scored a run in over ' + last.over + '.'
    const names = [...totals].filter(([, n]) => n === best).map(([name]) => name)
    return (
      names.join(' and ') +
      ' scored ' +
      best +
      (best === 1 ? ' run' : ' runs') +
      (names.length > 1 ? ' each' : '') +
      ' in over ' +
      last.over +
      '.'
    )
  }
  const routes: [RegExp, string][] = [
    [/previous match|last match|previous simulated/, 'previous'],
    [/who won|match result/, 'result'],
    [/(last|previous|prior) over/, 'over'],
    [/required|need|chase|target/, 'need'],
    [/strike rate/, 'strike'],
    [/partnership|current pair/, 'partnership'],
    [/boundar|boundaries/, 'boundaries'],
    [/most wickets|top bowler|leading bowler/, 'bowler'],
    [/top scor|highest scor|most runs|leading (?:run )?scor/, 'top'],
    [/run rate|crr/, 'runrate'],
    [/score|how many wickets|winning/, 'score'],
  ]
  const known = routes.find(([re]) => re.test(q.toLowerCase()))?.[1]
  const intent =
    known ??
    (configured()
      ? await choose(
          'Classify this current simulated cricket match question. Return unknown for other questions.',
          q,
          [...Object.keys(options), 'previous', 'over', 'unknown'],
        ).catch(() => undefined)
      : undefined)
  if (intent === 'previous')
    return (
      (await Cycle.findOne({ cycleId: { $lt: m.cycleId } }).sort({ cycleId: -1 }))?.result || absent
    )
  if (intent === 'over') {
    const last = balls.findLast((b) => b.overEnd && b.innings === m.innings)
    return last
      ? 'Over ' +
          last.over +
          ' yielded ' +
          last.overRuns +
          ' runs. ' +
          balls.filter((b) => b.innings === m.innings && b.over === last.over && b.wicket).length +
          ' wickets fell.'
      : absent
  }
  return intent && Object.hasOwn(options, intent) ? options[intent as keyof typeof options] : absent
}
export type Publish = (event: any) => Promise<void>
export async function enrich(b: Ball, m: Match, publish: Publish, fallback = false) {
  const ai = configured() && !fallback,
    source = ai ? 'Gemini' : 'Match data'
  const key = { matchId: b.matchId, seq: b.seq, cycleId: b.cycleId, innings: b.innings }
  const line =
    fact(b) +
    (b.shot && b.batRuns
      ? ' ' + b.shot.shotType + ' towards ' + b.shot.direction.toLowerCase() + '.'
      : '')
  const lines = [
    line,
    b.bowler + ' to ' + b.batter + '. ' + line,
    line + ' The score moves to ' + b.score + '/' + b.wickets + '.',
  ]
  let highlights: string[] = []
  let text = line
  if (b.end) {
    const i = current(m),
      bat = m.players[i.team].slice().sort((a, b) => b.runs - a.runs)[0],
      bowler = m.players[1 - i.team]
        .filter((p) => p.bowled || p.wd || p.nb)
        .sort((a, b) => b.wickets - a.wickets || a.conceded - b.conceded)[0]
    const pairs = [
      [stats(m).score, sidesOf(m)[i.team].name + ' finish on ' + i.runs + '/' + i.wickets + '.'],
      [
        bat.name + ' scored ' + bat.runs + ' runs.',
        bat.name + ' made ' + bat.runs + ' off ' + bat.balls + '.',
      ],
      [
        bowler.name + ' took ' + bowler.wickets + ' wickets.',
        bowler.name + ' returned ' + bowler.wickets + ' for ' + bowler.conceded + '.',
      ],
    ]
    // Select one verified package so the last ball and its summary use a single provider call.
    const versions = lines.map((text, index) => ({
      text,
      highlights: pairs.map((pair, k) => pair[index === 2 ? k % 2 : index]),
    }))
    const choice = ai
      ? await choose(
          'Select the clearest verified commentary and three highlights. Return the zero-based option index.',
          versions,
          ['0', '1', '2'],
          'commentary',
        )
      : '0'
    ;({ text, highlights } = versions[Number(choice)])
  } else if (ai) {
    text = await choose('Select the most engaging accurate ball commentary.', b, lines, 'commentary')
  }
  await tx(async (session) => {
    await Comment.updateOne(key, { $set: { text, source } }, { upsert: true, session })
    await Delivery.updateOne(key, { $set: { commentary: text, source } }, { session })
    if (b.end) await Summary.updateOne(key, { $set: { highlights, source } }, { upsert: true, session })
  })
  await publish({ type: 'commentary', seq: b.seq, text, source })
  if (b.end) await publish({ type: 'innings-summary', ...key, highlights, source })
}
