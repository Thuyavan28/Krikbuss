import { OAuth2Client } from 'google-auth-library'
import { env, prod, port } from './env.ts'
export const google = new OAuth2Client()
export function googleConfig() {
  return {
    googleClientId: env.GOOGLE_CLIENT_ID || null,
    allowedOrigins: env.GOOGLE_ALLOWED_ORIGINS
      ? env.GOOGLE_ALLOWED_ORIGINS.split(',').map((x) => x.trim())
      : prod
        ? []
        : [...new Set([port, 5173, 4173])].map((p) => 'http://localhost:' + p),
  }
}
