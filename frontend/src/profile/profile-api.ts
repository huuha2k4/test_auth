import type { AxiosRequestConfig } from 'axios';
import { authenticatedApi } from '../api';
import type { ResponseBody, User } from '../api';

export class AvatarUploadError extends Error {}

const configFor = (sessionId: string): AxiosRequestConfig & { sessionId: string } => ({ sessionId });

export async function saveProfile(sessionId: string, fullName: string) {
  const response = await authenticatedApi.patch<ResponseBody<User>>('/profile', { fullName }, configFor(sessionId));
  return response.data.data;
}

export async function uploadAvatar(sessionId: string, image: Blob) {
  const { data } = await authenticatedApi.post<ResponseBody<{ uploadUrl: string; ticket: string }>>('/profile/avatar/uploads', {
    contentType: image.type, size: image.size,
  }, configFor(sessionId));
  let uploaded: Response;
  try {
    uploaded = await fetch(data.data.uploadUrl, {
      method: 'PUT', body: image, headers: { 'Content-Type': image.type }, credentials: 'omit',
      referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new AvatarUploadError('Không thể tải ảnh lên kho lưu trữ. Vui lòng thử lại.');
  }
  if (!uploaded.ok) throw new AvatarUploadError('Kho lưu trữ chưa nhận được ảnh. Vui lòng thử lại.');
  const response = await authenticatedApi.post<ResponseBody<User>>('/profile/avatar/confirm', { ticket: data.data.ticket }, {
    ...configFor(sessionId), timeout: 40_000,
  });
  return response.data.data;
}

export async function removeAvatar(sessionId: string) {
  const response = await authenticatedApi.delete<ResponseBody<User>>('/profile/avatar', configFor(sessionId));
  return response.data.data;
}
