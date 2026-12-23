export default {
  test: {
    env: {
      REDIS_URL: process.env.QA_REDIS_URL || '',
      GEMINI_API_KEY: '',
      GEMINI_API_KEY_FALLBACK: '',
      GEMINI_MODEL: '',
      GEMINI_MODERATION_MODEL: '',
    },
    include: ['tests/*.test.ts'],
    testTimeout: 30000,
    hookTimeout: 90000,
  },
}
