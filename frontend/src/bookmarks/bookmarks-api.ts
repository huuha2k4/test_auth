import { api, authorization } from '../api';
import type { ResponseBody } from '../api';

export const categoryLabels = {
  HOSTING: 'Hosting',
  DATABASE: 'Cơ sở dữ liệu',
  CLOUD: 'Cloud & VPS',
  AI: 'Trí tuệ nhân tạo',
  API: 'Dịch vụ API',
  DOMAIN: 'Tên miền & DNS',
  DEV_TOOLS: 'Công cụ lập trình',
  OTHER: 'Khác',
};

export type Category = keyof typeof categoryLabels;
export const categories = Object.keys(categoryLabels) as Category[];

export interface Bookmark {
  id: string;
  name: string;
  url: string;
  category: string;
  description: string | null;
  iconUrl: string | null;
  isFavorite: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type BookmarkInput = { name: string; url: string; category: Category; description: string };
export type BookmarkOrder = Pick<Bookmark, 'id' | 'sortOrder' | 'updatedAt'>;

export function bookmarkCategory(category: string): Category {
  return Object.hasOwn(categoryLabels, category) ? category as Category : 'OTHER';
}

export async function listBookmarks(token: string, signal: AbortSignal) {
  const response = await api.get<ResponseBody<Bookmark[]>>('/bookmarks', { ...authorization(token), signal });
  return response.data.data;
}

export async function saveBookmark(token: string, input: BookmarkInput, id?: string) {
  const headers = authorization(token);
  const response = id
    ? await api.patch<ResponseBody<Bookmark>>(`/bookmarks/${id}`, input, headers)
    : await api.post<ResponseBody<Bookmark>>('/bookmarks', input, headers);
  return response.data.data;
}

export async function removeBookmark(token: string, id: string) {
  await api.delete(`/bookmarks/${id}`, authorization(token));
}

export async function setBookmarkFavorite(token: string, id: string, isFavorite: boolean) {
  const response = await api.patch<ResponseBody<Bookmark>>(`/bookmarks/${id}/favorite`, { isFavorite }, authorization(token));
  return response.data.data;
}

export async function reorderBookmarks(token: string, category: Category, ids: string[]) {
  const response = await api.patch<ResponseBody<BookmarkOrder[]>>('/bookmarks/reorder', { category, ids }, authorization(token));
  return response.data.data;
}
