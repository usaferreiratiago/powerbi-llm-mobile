// Verify these paths against the NestJS Swagger document before enabling API mode.
export const apiContract = {
  auth: { login: '/auth/login', me: '/auth/me' },
  organizations: { list: '/organizations' },
  dashboard: { summary: '/mobile/dashboard' },
  semanticModels: { list: '/semantic-models', detail: (id: string) => `/semantic-models/${id}` },
  glossary: { list: '/glossary' },
  measures: { improvements: '/measures/ai-improvements', review: (id: string) => `/measures/ai-improvements/${id}/review` },
  ai: { ask: '/ai/chat' },
} as const;
