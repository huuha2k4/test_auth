import axios from 'axios';
import { authenticatedApi, errorMessage } from '../api';
import type { ResponseBody } from '../api';

export const AI_SUPPORTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AiSupportedImageMime = (typeof AI_SUPPORTED_IMAGE_TYPES)[number];

export const AI_IMAGE_LIMITS = {
  maxCountPerMessage: 4,
  maxBytesPerImage: 2 * 1024 * 1024, // 2 MiB default backend limit
  maxBytesPerMessage: 8 * 1024 * 1024, // 8 MiB
  maxDimension: 4096,
  maxPixels: 16_000_000,
} as const;

export interface AiModel {
  id: string;
  displayName: string;
  isDefault: boolean;
  supportsImages: boolean;
}

export interface AiConversation {
  id: string;
  title: string;
  model: string;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AiAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: string;
  createdAt: string;
}

export type AiMessageRole = 'user' | 'model';
export type AiMessageStatus = 'pending' | 'completed' | 'failed';

export interface AiMessage {
  id: string;
  conversationId: string;
  sequenceNo: string;
  role: AiMessageRole;
  content: string;
  model: string | null;
  status: AiMessageStatus;
  inputTokens: number | null;
  outputTokens: number | null;
  responseTimeMs: number | null;
  errorCode: string | null;
  attachments?: AiAttachment[];
  createdAt: string;
}

export interface AiPaged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface AiTurnResult {
  conversationId: string;
  userMessage: AiMessage;
  assistantMessage: AiMessage;
}

export interface AiPreparedUpload {
  uploadId: string;
  uploadUrl: string;
  expiresAt: string;
  method: 'PUT';
  headers: Record<string, string>;
}

export interface AiDownloadInfo {
  attachment: AiAttachment;
  downloadUrl: string;
  expiresIn: number;
}

export interface AiCleanupResult {
  removed: number;
  remainingInBatch: number;
}

export interface AiErrorPayload {
  status?: number;
  code?: string;
  message: string;
  data?: {
    conversationId?: string;
    messageId?: string;
    userMessageId?: string;
  };
}

type RawAiError = {
  error?: {
    code?: string;
    message?: string;
    details?: string[];
  };
  data?: {
    conversationId?: string;
    messageId?: string;
    userMessageId?: string;
  };
};

const AI_REQUEST_TIMEOUT_MS = 60_000;

export function parseAiError(error: unknown): AiErrorPayload {
  if (axios.isAxiosError<RawAiError>(error)) {
    const status = error.response?.status;
    const code = error.response?.data?.error?.code;
    const data = error.response?.data?.data;
    if (error.code === 'ECONNABORTED' || status === 504) {
      return {
        status,
        code: code ?? 'AI_GEMINI_TIMEOUT',
        message: 'AI phản hồi quá thời gian chờ. Bạn có thể tải lại hoặc thử lại.',
        data,
      };
    }
    if (!error.response) {
      return {
        code: 'NETWORK_ERROR',
        message: 'Mất kết nối mạng. Vui lòng kiểm tra đường truyền và thử lại.',
      };
    }
    return {
      status,
      code,
      message: errorMessage(error),
      data,
    };
  }
  if (error instanceof Error && error.message) {
    return { message: error.message };
  }
  return { message: 'Đã xảy ra lỗi. Vui lòng thử lại.' };
}

export async function listAiModels(signal?: AbortSignal) {
  const response = await authenticatedApi.get<ResponseBody<AiModel[]>>('/ai/models', { signal });
  return response.data.data;
}

export async function createAiConversation(
  input: { title?: string; model?: string } = {},
  signal?: AbortSignal,
) {
  const response = await authenticatedApi.post<ResponseBody<AiConversation>>('/ai/conversations', input, { signal });
  return response.data.data;
}

export async function listAiConversations(
  params: { page?: number; limit?: number; q?: string } = {},
  signal?: AbortSignal,
) {
  const response = await authenticatedApi.get<ResponseBody<AiPaged<AiConversation>>>('/ai/conversations', {
    params,
    signal,
  });
  return response.data.data;
}

export async function getAiConversation(id: string, signal?: AbortSignal) {
  const response = await authenticatedApi.get<ResponseBody<AiConversation>>(`/ai/conversations/${id}`, { signal });
  return response.data.data;
}

export async function updateAiConversation(
  id: string,
  input: { title?: string; model?: string },
) {
  const response = await authenticatedApi.patch<ResponseBody<AiConversation>>(`/ai/conversations/${id}`, input);
  return response.data.data;
}

export async function pinAiConversation(id: string, isPinned: boolean) {
  const response = await authenticatedApi.patch<ResponseBody<AiConversation>>(`/ai/conversations/${id}/pin`, {
    isPinned,
  });
  return response.data.data;
}

export async function deleteAiConversation(id: string) {
  const response = await authenticatedApi.delete<ResponseBody<{ id: string }>>(`/ai/conversations/${id}`);
  return response.data.data;
}

export async function listAiMessages(
  conversationId: string,
  params: { page?: number; limit?: number } = {},
  signal?: AbortSignal,
) {
  const response = await authenticatedApi.get<ResponseBody<AiPaged<AiMessage>>>(
    `/ai/conversations/${conversationId}/messages`,
    { params, signal },
  );
  return response.data.data;
}

export async function sendAiMessage(
  conversationId: string,
  payload: { content?: string; attachments?: { uploadId: string }[] },
  idempotencyKey: string,
  signal?: AbortSignal,
) {
  const response = await authenticatedApi.post<ResponseBody<AiTurnResult>>(
    `/ai/conversations/${conversationId}/messages`,
    payload,
    {
      headers: { 'Idempotency-Key': idempotencyKey },
      timeout: AI_REQUEST_TIMEOUT_MS,
      signal,
    },
  );
  return response.data.data;
}

export async function retryAiMessage(conversationId: string, messageId: string) {
  const response = await authenticatedApi.post<ResponseBody<AiTurnResult>>(
    `/ai/conversations/${conversationId}/messages/${messageId}/retry`,
    null,
    { timeout: AI_REQUEST_TIMEOUT_MS },
  );
  return response.data.data;
}

export async function prepareAiImageUpload(
  conversationId: string,
  input: { fileName: string; mimeType: AiSupportedImageMime; fileSize: number },
  signal?: AbortSignal,
) {
  const response = await authenticatedApi.post<ResponseBody<AiPreparedUpload>>(
    `/ai/conversations/${conversationId}/uploads`,
    input,
    { signal },
  );
  return response.data.data;
}

export async function cancelAiImageUpload(conversationId: string, uploadId: string) {
  const response = await authenticatedApi.delete<ResponseBody<{ uploadId: string; cleanupAfter: string }>>(
    `/ai/conversations/${conversationId}/uploads/${uploadId}`,
  );
  return response.data.data;
}

export async function getAiAttachmentDownloadUrl(
  conversationId: string,
  attachmentId: string,
  signal?: AbortSignal,
) {
  const response = await authenticatedApi.get<ResponseBody<AiDownloadInfo>>(
    `/ai/conversations/${conversationId}/attachments/${attachmentId}/download`,
    { signal },
  );
  return response.data.data;
}

export async function cleanupAiUploads(signal?: AbortSignal) {
  const response = await authenticatedApi.post<ResponseBody<AiCleanupResult>>('/ai/uploads/cleanup', null, {
    signal,
  });
  return response.data.data;
}

/**
 * Direct PUT to Tigris presigned URL without JWT, cookies, or S3 credentials.
 * Treats HTTP 412 (Precondition Failed from If-None-Match: *) as already uploaded on retry.
 */
export async function putPresignedImage(
  upload: AiPreparedUpload,
  blob: Blob,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(upload.uploadUrl, {
    method: upload.method,
    credentials: 'omit',
    headers: upload.headers,
    body: blob,
    signal,
  });

  if (response.ok || response.status === 412) {
    return;
  }

  if (response.status === 403) {
    throw new Error('URL tải ảnh đã hết hạn. Vui lòng thử lại.');
  }
  throw new Error(`Tải ảnh lên lưu trữ thất bại (HTTP ${response.status}).`);
}
