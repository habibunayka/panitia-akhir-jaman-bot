import path from 'path'

const ROOT_DIR = process.cwd()
const aiMaxOutputTokens = Number(process.env.AI_MAX_OUTPUT_TOKENS || 300)

export const CONFIG = {
  PREFIX: process.env.BOT_PREFIX || '/',
  DB_PATH: process.env.DB_PATH || path.join(ROOT_DIR, 'db.json'),
  AUTH_DIR: process.env.AUTH_DIR || path.join(ROOT_DIR, 'auth_info'),
  LOG_LEVEL: process.env.LOG_LEVEL || 'silent',
  AI_ENABLED: process.env.AI_ENABLED ? process.env.AI_ENABLED === 'true' : Boolean(process.env.OPENAI_API_KEY),
  OPENAI_API_KEY: process.env.OPENAI_API_KEY || '',
  OPENAI_MODEL: process.env.OPENAI_MODEL || 'gpt-5-mini',
  AI_MAX_OUTPUT_TOKENS: Number.isFinite(aiMaxOutputTokens) && aiMaxOutputTokens > 0 ? aiMaxOutputTokens : 300
}
