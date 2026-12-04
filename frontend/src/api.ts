import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL?.trim() || 'http://localhost:3000/api',
  timeout: 15_000,
});

export interface User {
  id: string;
  fullName: string;
  email: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export type ResponseBody<T> = { success: true; data: T };
type ApiError = { error?: { message?: string; details?: string[] } };
type Login = { email: string; password: string };
type Registration = Login & { fullName: string; confirmPassword: string };

export function errorMessage(error: unknown) {
  if (axios.isAxiosError<ApiError>(error)) {
    const details = error.response?.data?.error?.details;
    if (details?.length) return details[0];
    return error.response?.data?.error?.message ?? 'Không thể kết nối với máy chủ. Vui lòng thử lại.';
  }
  return 'Đã xảy ra lỗi. Vui lòng thử lại.';
}

export const authorization = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });

export async function register(values: Registration) {
  await api.post('/auth/register', values);
}

export async function login(values: Login) {
  const response = await api.post<ResponseBody<{ accessToken: string; user: User }>>('/auth/login', values);
  return response.data.data;
}

export async function profile(token: string, signal: AbortSignal) {
  const response = await api.get<ResponseBody<User>>('/auth/me', { ...authorization(token), signal });
  return response.data.data;
}

export async function logout(token: string) {
  await api.post('/auth/logout', null, { ...authorization(token), timeout: 3000 });
}

export type Health =
  | { state: 'up'; roundTripMs: number; queryMs?: number }
  | { state: 'down'; roundTripMs: number; queryMs?: number }
  | { state: 'unreachable' };

type HealthBody = { data?: { status?: 'up' | 'down'; responseTimeMs?: number } };

export async function checkHealth(endpoint: '/health' | '/health/db', signal: AbortSignal): Promise<Health> {
  const start = performance.now();
  try {
    const response = await api.get<HealthBody>(endpoint, {
      signal,
      validateStatus: (status) => status === 200 || status === 503,
    });
    const data = response.data?.data;
    if ((response.status === 200 && data?.status === 'up') || (response.status === 503 && data?.status === 'down')) {
      return {
        state: data.status,
        roundTripMs: Math.round(performance.now() - start),
        queryMs: data.responseTimeMs,
      };
    }
  } catch {
    return { state: 'unreachable' };
  }
  return { state: 'unreachable' };
}
