import { AiError } from './ai-errors';

export const hardImageCount = 8;
export const hardImageBytes = 4 * 1024 * 1024;

function limit(name: string, fallback: number, max: number, min = 1) {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new AiError('AI_IMAGE_CONFIG');
  }
  return value;
}

export function imageLimits() {
  return {
    count: limit('AI_MAX_IMAGES_PER_MESSAGE', 4, hardImageCount),
    fileBytes: limit('AI_MAX_IMAGE_BYTES', 2 * 1024 * 1024, hardImageBytes),
    messageBytes: limit('AI_MAX_MESSAGE_IMAGE_BYTES', 8 * 1024 * 1024, 8 * 1024 * 1024),
    pixels: limit('AI_MAX_IMAGE_PIXELS', 16_000_000, 25_000_000),
    side: limit('AI_MAX_IMAGE_DIMENSION', 4096, 8192),
    historyCount: limit('AI_MAX_HISTORY_IMAGES', 4, hardImageCount, 0),
    historyBytes: limit('AI_MAX_HISTORY_IMAGE_BYTES', 4 * 1024 * 1024, 4 * 1024 * 1024, 0),
  };
}
