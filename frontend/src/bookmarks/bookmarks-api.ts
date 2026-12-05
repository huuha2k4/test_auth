import { authenticatedApi } from '../api';
import type { ResponseBody } from '../api';

export const categoryLabels = {
  MY_WEBSITES: 'Website của tôi',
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

export type BookmarkInput = { name: string; url: string; category: Category; description: string; icon_url: string };
export type BookmarkOrder = Pick<Bookmark, 'id' | 'sortOrder' | 'updatedAt'>;

export function bookmarkCategory(category: string): Category {
  return Object.hasOwn(categoryLabels, category) ? category as Category : 'OTHER';
}

export async function listBookmarks(signal: AbortSignal) {
  const response = await authenticatedApi.get<ResponseBody<Bookmark[]>>('/bookmarks', { signal });
  return response.data.data;
}

export async function saveBookmark(input: BookmarkInput, id?: string) {
  const payload = { ...input, icon_url: input.icon_url || null };
  const response = id
    ? await authenticatedApi.patch<ResponseBody<Bookmark>>(`/bookmarks/${id}`, payload)
    : await authenticatedApi.post<ResponseBody<Bookmark>>('/bookmarks', payload);
  return response.data.data;
}

export async function removeBookmark(id: string) {
  await authenticatedApi.delete(`/bookmarks/${id}`);
}

export async function setBookmarkFavorite(id: string, isFavorite: boolean) {
  const response = await authenticatedApi.patch<ResponseBody<Bookmark>>(`/bookmarks/${id}/favorite`, { isFavorite });
  return response.data.data;
}

export async function reorderBookmarks(category: Category, ids: string[]) {
  const response = await authenticatedApi.patch<ResponseBody<BookmarkOrder[]>>('/bookmarks/reorder', { category, ids });
  return response.data.data;
}
