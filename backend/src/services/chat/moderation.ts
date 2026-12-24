import { fail } from '../../utils/errors.ts'
import { configured, choose, Blocked } from '../../config/gemini.ts'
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
