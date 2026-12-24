// Keep diagnostics limited to variable names. Never serialize values or provider responses.
export function productionIssues(env: NodeJS.ProcessEnv) {
  const issues: string[] = []
  const originsValid = (value: string) =>
    value.split(',').every((part) => {
      try {
        const url = new URL(part.trim())
        return url.protocol === 'https:' && url.origin === part.trim()
      } catch {
        return false
      }
    })
  if (!/^mongodb(?:\+srv)?:\/\/[^/?#]+\/[^/?#]+(?:\?.*)?$/.test(env.MONGODB_URI || ''))
    issues.push('MONGODB_URI')
  try {
    const redis = new URL(env.REDIS_URL || '')
    if (
      !['redis:', 'rediss:'].includes(redis.protocol) ||
      !redis.hostname ||
      (redis.hostname.endsWith('.upstash.io') && redis.protocol !== 'rediss:')
    )
      issues.push('REDIS_URL')
  } catch {
    issues.push('REDIS_URL')
  }
  if (env.CORS_ALLOWED_ORIGINS && !originsValid(env.CORS_ALLOWED_ORIGINS))
    issues.push('CORS_ALLOWED_ORIGINS')
  if ((env.JWT_SECRET?.trim().length || 0) < 32) issues.push('JWT_SECRET')
  if (!env.GEMINI_MODEL?.trim()) issues.push('GEMINI_MODEL')
  if (!env.GEMINI_API_KEY?.trim() && !env.GEMINI_API_KEY_FALLBACK?.trim())
    issues.push('GEMINI_API_KEY or GEMINI_API_KEY_FALLBACK')
  if (!/^(mailto:|https:\/\/)\S+/.test(env.VAPID_SUBJECT || '')) issues.push('VAPID_SUBJECT')
  if (Buffer.from(env.VAPID_PUBLIC_KEY || '', 'base64url').length !== 65)
    issues.push('VAPID_PUBLIC_KEY')
  if (Buffer.from(env.VAPID_PRIVATE_KEY || '', 'base64url').length !== 32)
    issues.push('VAPID_PRIVATE_KEY')
  const id = env.GOOGLE_CLIENT_ID
  if (id && !/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) issues.push('GOOGLE_CLIENT_ID')
  if (env.GOOGLE_ALLOWED_ORIGINS && !originsValid(env.GOOGLE_ALLOWED_ORIGINS))
    issues.push('GOOGLE_ALLOWED_ORIGINS')
  return issues
}
