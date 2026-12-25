const ALLOWED_MODELS = [
  { id: 'auto', label: 'Auto (Best Available)' },
  { id: 'google/gemma-4-31b-it:free', label: 'Gemma 4 31B' },
  { id: 'google/gemma-3-27b:free', label: 'Gemma 3 27B' },
  { id: 'qwen/qwen-3-72b-instruct:free', label: 'Qwen 3 72B' },
  { id: 'mistralai/mistral-small-instruct:free', label: 'Mistral Small' },
  { id: 'google/gemma-2-9b-it:free', label: 'Gemma 2 9B' },
];

const FALLBACK_MODELS = [
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'google/gemma-3-27b:free',
  'qwen/qwen-3-72b-instruct:free',
  'mistralai/mistral-small-instruct:free',
  'google/gemma-2-9b-it:free',
];

const ALLOWED_MODEL_IDS = new Set(ALLOWED_MODELS.map((m) => m.id));

const MAX_TITLE_LENGTH = 120;
const MAX_MESSAGE_LENGTH = 10000;
const MAX_DOC_CHARS_PER_FILE = 20000;
const MAX_TOTAL_CONTEXT_CHARS = 30000;
const MAX_GUEST_HISTORY_MESSAGES = 10;

let warnedMissingJwt = false;

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.trim()) {
    return secret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET environment variable must be set in production');
  }
  if (!warnedMissingJwt) {
    warnedMissingJwt = true;
    console.warn('[WARN] JWT_SECRET is not set. Using a shared development fallback secret.');
  }
  return 'pocketgpt-dev-only-jwt-secret-change-me';
}

function isValidModel(modelId) {
  return typeof modelId === 'string' && ALLOWED_MODEL_IDS.has(modelId);
}

function sanitizeFilename(name) {
  if (typeof name !== 'string') return 'document';
  return name
    .replace(/[\r\n\t\0[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'document';
}

module.exports = {
  ALLOWED_MODELS,
  FALLBACK_MODELS,
  MAX_TITLE_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_DOC_CHARS_PER_FILE,
  MAX_TOTAL_CONTEXT_CHARS,
  MAX_GUEST_HISTORY_MESSAGES,
  getJwtSecret,
  isValidModel,
  sanitizeFilename,
};
