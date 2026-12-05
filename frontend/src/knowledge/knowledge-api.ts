import { authenticatedApi } from '../api';
import type { ResponseBody } from '../api';

export interface KnowledgeFolder {
  id: string;
  parentId: string | null;
  name: string;
  description: string | null;
  color: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  _count: {
    children: number;
    documents: number;
  };
}

export interface FolderTreeNode extends KnowledgeFolder {
  children: FolderTreeNode[];
}

export interface KnowledgeDocumentSummary {
  id: string;
  folderId: string | null;
  title: string;
  isFavorite: boolean;
  sortOrder: number;
  lastViewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TipTapMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface TipTapNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNode[];
  marks?: TipTapMark[];
  text?: string;
}

export interface TipTapDoc {
  type: 'doc';
  content?: TipTapNode[];
}

export interface KnowledgeDocumentDetail extends KnowledgeDocumentSummary {
  content: TipTapDoc;
  version: string;
}

export interface KnowledgeDocumentSaved extends KnowledgeDocumentSummary {
  version: string;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface KnowledgeOverview {
  folderCount: number;
  documentCount: number;
  favoriteCount: number;
  rootFolders: KnowledgeFolder[];
  recentlyUpdated: KnowledgeDocumentSummary[];
  recentlyViewed: KnowledgeDocumentSummary[];
}

export interface FolderContents {
  folder: KnowledgeFolder;
  folders: Paged<KnowledgeFolder>;
  documents: Paged<KnowledgeDocumentSummary>;
}

export interface KnowledgeSearchItem {
  id: string;
  type: 'folder' | 'document';
  title: string;
  folderId: string | null;
  preview: string | null;
}

export const EMPTY_DOC: TipTapDoc = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
};

export async function getOverview(signal?: AbortSignal) {
  const response = await authenticatedApi.get<ResponseBody<KnowledgeOverview>>('/knowledge/overview', { signal });
  return response.data.data;
}

export async function listFolders(
  params: { page?: number; limit?: number; parentId?: string } = {},
  signal?: AbortSignal,
) {
  const response = await authenticatedApi.get<ResponseBody<Paged<KnowledgeFolder>>>('/knowledge/folders', {
    params,
    signal,
  });
  return response.data.data;
}

export async function getFolderTree(signal?: AbortSignal) {
  const response = await authenticatedApi.get<ResponseBody<FolderTreeNode[]>>('/knowledge/folders/tree', { signal });
  return response.data.data;
}

export async function getFolder(id: string, signal?: AbortSignal) {
  const response = await authenticatedApi.get<ResponseBody<KnowledgeFolder>>(`/knowledge/folders/${id}`, { signal });
  return response.data.data;
}

export async function getFolderContents(
  id: string,
  params: { page?: number; limit?: number } = {},
  signal?: AbortSignal,
) {
  const response = await authenticatedApi.get<ResponseBody<FolderContents>>(`/knowledge/folders/${id}/contents`, {
    params,
    signal,
  });
  return response.data.data;
}

export async function createFolder(input: {
  name: string;
  parentId?: string | null;
  description?: string | null;
  color?: string | null;
}) {
  const response = await authenticatedApi.post<ResponseBody<KnowledgeFolder>>('/knowledge/folders', input);
  return response.data.data;
}

export async function updateFolder(
  id: string,
  input: { name?: string; description?: string | null; color?: string | null },
) {
  const response = await authenticatedApi.patch<ResponseBody<KnowledgeFolder>>(`/knowledge/folders/${id}`, input);
  return response.data.data;
}

export async function moveFolder(id: string, parentId: string | null) {
  const response = await authenticatedApi.patch<ResponseBody<KnowledgeFolder>>(`/knowledge/folders/${id}/move`, {
    parentId,
  });
  return response.data.data;
}

export async function reorderFolders(parentId: string | null, ids: string[]) {
  const response = await authenticatedApi.patch<ResponseBody<{ id: string; sortOrder: number }[]>>(
    '/knowledge/folders/reorder',
    { parentId, ids },
  );
  return response.data.data;
}

export async function deleteFolder(id: string) {
  const response = await authenticatedApi.delete<ResponseBody<{ id: string }>>(`/knowledge/folders/${id}`);
  return response.data.data;
}

export async function listDocuments(
  params: { page?: number; limit?: number; folderId?: string } = {},
  signal?: AbortSignal,
) {
  const response = await authenticatedApi.get<ResponseBody<Paged<KnowledgeDocumentSummary>>>('/knowledge/documents', {
    params,
    signal,
  });
  return response.data.data;
}

export async function listFavoriteDocuments(params: { page?: number; limit?: number } = {}, signal?: AbortSignal) {
  const response = await authenticatedApi.get<ResponseBody<Paged<KnowledgeDocumentSummary>>>(
    '/knowledge/documents/favorites',
    { params, signal },
  );
  return response.data.data;
}

export async function listRecentDocuments(params: { page?: number; limit?: number } = {}, signal?: AbortSignal) {
  const response = await authenticatedApi.get<ResponseBody<Paged<KnowledgeDocumentSummary>>>(
    '/knowledge/documents/recent',
    { params, signal },
  );
  return response.data.data;
}

export async function getDocument(id: string, signal?: AbortSignal) {
  const response = await authenticatedApi.get<ResponseBody<KnowledgeDocumentDetail>>(
    `/knowledge/documents/${id}`,
    { signal },
  );
  return response.data.data;
}

export async function createDocument(input: {
  title: string;
  folderId?: string | null;
  content?: TipTapDoc;
}) {
  const response = await authenticatedApi.post<ResponseBody<KnowledgeDocumentSaved>>('/knowledge/documents', input);
  return response.data.data;
}

export async function updateDocument(
  id: string,
  input: { version: string; title?: string; content?: TipTapDoc },
) {
  const response = await authenticatedApi.patch<ResponseBody<KnowledgeDocumentSaved>>(
    `/knowledge/documents/${id}`,
    input,
  );
  return response.data.data;
}

export async function moveDocument(id: string, folderId: string | null) {
  const response = await authenticatedApi.patch<ResponseBody<KnowledgeDocumentSummary>>(
    `/knowledge/documents/${id}/move`,
    { folderId },
  );
  return response.data.data;
}

export async function setDocumentFavorite(id: string, isFavorite: boolean) {
  const response = await authenticatedApi.patch<ResponseBody<KnowledgeDocumentSummary>>(
    `/knowledge/documents/${id}/favorite`,
    { isFavorite },
  );
  return response.data.data;
}

export async function recordDocumentViewed(id: string) {
  const response = await authenticatedApi.patch<ResponseBody<KnowledgeDocumentSummary>>(
    `/knowledge/documents/${id}/viewed`,
  );
  return response.data.data;
}

export async function duplicateDocument(id: string) {
  const response = await authenticatedApi.post<ResponseBody<KnowledgeDocumentSaved>>(
    `/knowledge/documents/${id}/duplicate`,
  );
  return response.data.data;
}

export async function reorderDocuments(folderId: string | null, ids: string[]) {
  const response = await authenticatedApi.patch<ResponseBody<{ id: string; sortOrder: number }[]>>(
    '/knowledge/documents/reorder',
    { folderId, ids },
  );
  return response.data.data;
}

export async function deleteDocument(id: string) {
  const response = await authenticatedApi.delete<ResponseBody<{ id: string }>>(`/knowledge/documents/${id}`);
  return response.data.data;
}

export async function searchKnowledge(
  params: { q: string; page?: number; limit?: number },
  signal?: AbortSignal,
) {
  const response = await authenticatedApi.get<ResponseBody<Paged<KnowledgeSearchItem>>>('/knowledge/search', {
    params,
    signal,
  });
  return response.data.data;
}
