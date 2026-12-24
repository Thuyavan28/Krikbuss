import { z } from 'zod'

export const subscription = z.object({
  matchAlerts: z.boolean().optional(),
  endpoint: z
    .string()
    .url()
    .max(2048)
    .refine((s) => {
      const u = new URL(s)
      return (
        u.protocol === 'https:' &&
        !u.username &&
        !u.password &&
        !u.port &&
        /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*notify\.windows\.com)$/.test(
          u.hostname,
        )
      )
    }),
  keys: z.object({ auth: z.string().regex(/^[\w-]{22}$/), p256dh: z.string().regex(/^[\w-]{87}$/) }),
})
