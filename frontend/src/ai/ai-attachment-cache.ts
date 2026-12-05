import { getAiAttachmentDownloadUrl } from './ai-api';

type CachedUrlEntry = {
  url: string;
  expiresAtMs: number;
};

const urlCache = new Map<string, CachedUrlEntry>();
const inFlight = new Map<string, Promise<string>>();

const SAFETY_BUFFER_MS = 10_000;

export function getCachedAttachmentUrl(attachmentId: string): string | null {
  const entry = urlCache.get(attachmentId);
  if (!entry) return null;
  if (Date.now() + SAFETY_BUFFER_MS >= entry.expiresAtMs) {
    urlCache.delete(attachmentId);
    return null;
  }
  return entry.url;
}

export function invalidateAttachmentUrl(attachmentId: string) {
  urlCache.delete(attachmentId);
}

export async function resolveAttachmentUrl(
  conversationId: string,
  attachmentId: string,
  forceRefresh = false,
): Promise<string> {
  if (!forceRefresh) {
    const cached = getCachedAttachmentUrl(attachmentId);
    if (cached) return cached;
  } else {
    urlCache.delete(attachmentId);
  }

  const pending = inFlight.get(attachmentId);
  if (pending) return pending;

  const request = getAiAttachmentDownloadUrl(conversationId, attachmentId)
    .then((res) => {
      const ttlMs = Math.max(15_000, (res.expiresIn || 120) * 1000);
      urlCache.set(attachmentId, {
        url: res.downloadUrl,
        expiresAtMs: Date.now() + ttlMs,
      });
      return res.downloadUrl;
    })
    .finally(() => {
      inFlight.delete(attachmentId);
    });

  inFlight.set(attachmentId, request);
  return request;
}
