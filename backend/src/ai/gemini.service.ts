import { Injectable } from '@nestjs/common';
import type { Content, GoogleGenAI, Model, Part } from '@google/genai' with { 'resolution-mode': 'import' };
import { AiError } from './ai-errors';
import { modelIdPattern } from './ai.dto';
import { imageLimits } from './ai-image-settings';
import type { AttachmentImage } from './ai-attachments.service';

export type HistoryTurn = { question: string; answer: string; images: AttachmentImage[] };
type MediaContext = {
  current: AttachmentImage[];
  load: (image: AttachmentImage, signal: AbortSignal) => Promise<Buffer>;
};
const maxContextBytes = 256_000;

function positiveInt(value: string | undefined, fallback: number, max: number) {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
    throw new AiError('AI_GEMINI_CONFIG');
  }
  return parsed;
}

function fromGemini(error: unknown, signal: AbortSignal, hasImages = false) {
  if (error instanceof AiError) return error;
  if (signal.aborted) return new AiError('AI_GEMINI_TIMEOUT');
  if (error instanceof Error && 'status' in error && typeof error.status === 'number') {
    const { status, message } = error;
    if (status === 401 || status === 403 || /API_KEY_INVALID|API key not valid|API_KEY_SERVICE_BLOCKED/i.test(message)) {
      return new AiError('AI_GEMINI_CONFIG');
    }
    if (status === 429) return new AiError('AI_GEMINI_RATE_LIMIT');
    if (hasImages && (status === 400 || status === 422) &&
        /(?:image|modality).*not supported|(?:unsupported|does not support).*?(?:image|modality)/i.test(message)) {
      return new AiError('AI_IMAGE_MODEL');
    }
    if (status === 404 || (status === 400 && /not supported.*model|model.*(?:not found|not supported)|not supported for generateContent/i.test(message))) {
      return new AiError('AI_INVALID_MODEL');
    }
    if (status === 408 || status === 504) return new AiError('AI_GEMINI_TIMEOUT');
    if (status === 413 || (status === 400 && /token.*limit|maximum.*token|context.*(?:limit|length)/i.test(message))) {
      return new AiError('AI_CONTEXT_LIMIT');
    }
    return new AiError('AI_GEMINI_UNAVAILABLE');
  }
  return new AiError('AI_GEMINI_NETWORK');
}

function content(role: 'user' | 'model', text: string): Content {
  return { role, parts: [{ text }] };
}

@Injectable()
export class GeminiService {
  private client?: Promise<GoogleGenAI>;
  private readonly metadata = new Map<string, { model: Model; expiresAt: number }>();

  private settings() {
    const model = process.env.GEMINI_MODEL?.trim() ?? '';
    const allowed = [...new Set((process.env.GEMINI_ALLOWED_MODELS ?? '').split(',').map((id) => id.trim()).filter(Boolean))];
    if (!process.env.GEMINI_API_KEY?.trim() || !allowed.includes(model) || allowed.length > 16 ||
        allowed.some((id) => !modelIdPattern.test(id))) {
      throw new AiError('AI_GEMINI_CONFIG');
    }
    return {
      model, allowed,
      timeout: positiveInt(process.env.GEMINI_TIMEOUT_MS, 45_000, 45_000),
      maxInput: positiveInt(process.env.GEMINI_MAX_CONTEXT_TOKENS, 32_000, 2_000_000),
      maxOutput: positiveInt(process.env.GEMINI_MAX_OUTPUT_TOKENS, 8192, 65_536),
    };
  }

  private get sdk() {
    return this.client ??= import('@google/genai').then(({ GoogleGenAI }) => new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY?.trim(),
      vertexai: false,
      apiVersion: 'v1beta',
      httpOptions: { retryOptions: { attempts: 1 } },
    }));
  }

  allowedModel(requested?: string) {
    const { model, allowed } = this.settings();
    const selected = requested ?? model;
    if (!allowed.includes(selected)) throw new AiError('AI_INVALID_MODEL');
    return selected;
  }

  private supportsImages(model: string) {
    const configured = process.env.GEMINI_IMAGE_MODELS ?? 'gemini-flash-lite-latest';
    return configured.split(',').some((entry) => entry.trim() === model);
  }

  requireImageModel(model: string) {
    if (!this.supportsImages(this.allowedModel(model))) throw new AiError('AI_IMAGE_MODEL');
  }

  private async modelInfo(id: string, abortSignal: AbortSignal) {
    const cached = this.metadata.get(id);
    if (cached && cached.expiresAt > Date.now()) return cached.model;
    const { models } = await this.sdk;
    const model = await models.get({ model: id, config: { abortSignal } });
    if (!model.supportedActions?.includes('generateContent') || !model.inputTokenLimit || !model.outputTokenLimit) {
      throw new AiError('AI_INVALID_MODEL');
    }
    this.metadata.set(id, { model, expiresAt: Date.now() + 300_000 });
    return model;
  }

  async validateModel(requested?: string) {
    const model = this.allowedModel(requested);
    const signal = AbortSignal.timeout(Math.min(this.settings().timeout, 5000));
    try {
      await this.modelInfo(model, signal);
      return model;
    } catch (error) {
      throw fromGemini(error, signal);
    }
  }

  async models() {
    const { allowed, model, timeout } = this.settings();
    const signal = AbortSignal.timeout(Math.min(timeout, 5000));
    const models = await Promise.all(allowed.map(async (id) => {
      try {
        const info = await this.modelInfo(id, signal);
        return { id, displayName: info.displayName ?? id, isDefault: id === model, supportsImages: this.supportsImages(id) };
      } catch (error) {
        const failure = fromGemini(error, signal);
        if (failure.aiCode === 'AI_INVALID_MODEL') return null;
        throw failure;
      }
    }));
    return models.filter((entry) => entry !== null);
  }

  private async context(model: string, question: string, history: HistoryTurn[], signal: AbortSignal, media?: MediaContext) {
    const currentImages = media?.current ?? [];
    const supportsImages = this.supportsImages(model);
    if (currentImages.length && !supportsImages) throw new AiError('AI_IMAGE_MODEL');
    const storageSignal = AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
    const used = new Set<string>();
    const userContent = async (text: string, refs: AttachmentImage[]): Promise<Content> => {
      const parts: Part[] = text.trim() || refs.length === 0 ? [{ text }] : [];
      for (const ref of refs) {
        const bytes = await media!.load(ref, storageSignal);
        used.add(ref.objectKey);
        parts.push({ inlineData: { mimeType: ref.mimeType, data: bytes.toString('base64') } });
      }
      return { role: 'user', parts };
    };

    const current = await userContent(question, currentImages);
    const recent: Content[] = [];
    let bytes = Buffer.byteLength(question);
    let historyBytes = 0;
    let historyCount = 0;
    const limits = media && supportsImages ? imageLimits() : undefined;
    for (const turn of history) {
      bytes += Buffer.byteLength(turn.question) + Buffer.byteLength(turn.answer);
      if (bytes > maxContextBytes) break;
      if (turn.images.length && !limits) break;
      const images = turn.images.filter((image) => !used.has(image.objectKey));
      if (turn.images.length && !images.length && !turn.question.trim()) break;
      historyBytes += images.reduce((sum, image) => sum + Number(image.fileSize), 0);
      historyCount += images.length;
      if (limits && (historyCount > limits.historyCount || historyBytes > limits.historyBytes)) break;
      recent.push(content('model', turn.answer), await userContent(turn.question, images));
    }
    recent.reverse();
    return { current, recent, hasImages: used.size > 0 };
  }

  async generate(model: string, question: string, history: HistoryTurn[], media?: MediaContext) {
    const settings = this.settings();
    this.allowedModel(model);
    const abortSignal = AbortSignal.timeout(settings.timeout);
    let hasImages = false;
    try {
      const info = await this.modelInfo(model, abortSignal);
      const { models } = await this.sdk;
      const budget = Math.min(settings.maxInput, info.inputTokenLimit!);
      const built = await this.context(model, question, history, abortSignal, media);
      const { current, recent } = built;
      hasImages = built.hasImages;
      const suffix = (pairs: number) => [...recent.slice(recent.length - pairs * 2), current];
      const fits = async (pairs: number) => {
        const counts = await models.countTokens({ model, contents: suffix(pairs), config: { abortSignal } });
        if (counts.totalTokens == null) throw new AiError('AI_GEMINI_UNAVAILABLE');
        return counts.totalTokens <= budget;
      };
      let pairs = recent.length / 2;
      if (!(await fits(pairs))) {
        if (!pairs || !(await fits(0))) throw new AiError('AI_CONTEXT_LIMIT');
        let low = 0;
        let high = pairs;
        while (high - low > 1) {
          const mid = Math.floor((low + high) / 2);
          if (await fits(mid)) low = mid;
          else high = mid;
        }
        pairs = low;
      }
      const started = performance.now();
      const response = await models.generateContent({
        model,
        contents: suffix(pairs),
        config: { abortSignal, maxOutputTokens: Math.min(settings.maxOutput, info.outputTokenLimit!) },
      });
      const responseTimeMs = Math.round(performance.now() - started);
      const finishReason = response.candidates?.[0]?.finishReason;
      const blockReason = response.promptFeedback?.blockReason;
      if ((blockReason && blockReason !== 'BLOCKED_REASON_UNSPECIFIED') || (finishReason && [
        'SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'MODEL_ARMOR', 'IMAGE_SAFETY',
      ].includes(finishReason))) throw new AiError('AI_GEMINI_BLOCKED');
      const text = response.text;
      if (!text?.trim()) throw new AiError('AI_GEMINI_EMPTY');
      return {
        content: text,
        inputTokens: response.usageMetadata?.promptTokenCount ?? null,
        outputTokens: response.usageMetadata?.candidatesTokenCount ?? null,
        responseTimeMs,
      };
    } catch (error) {
      throw fromGemini(error, abortSignal, hasImages);
    }
  }
}
