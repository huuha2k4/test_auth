import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';

const MAX_BYTES = 1024 * 1024;
const MAX_NODES = 20_000;
const MAX_DEPTH = 32;

const blockTypes = ['paragraph', 'heading', 'bulletList', 'orderedList', 'blockquote', 'codeBlock', 'horizontalRule', 'table'];
const childrenByNode: Record<string, string[]> = {
  doc: blockTypes,
  paragraph: ['text', 'hardBreak'],
  heading: ['text', 'hardBreak'],
  bulletList: ['listItem'],
  orderedList: ['listItem'],
  listItem: blockTypes,
  blockquote: blockTypes,
  codeBlock: ['text'],
  table: ['tableRow'],
  tableRow: ['tableCell', 'tableHeader'],
  tableCell: blockTypes,
  tableHeader: blockTypes,
};
const requireChildren = new Set(['bulletList', 'orderedList', 'listItem', 'blockquote', 'table', 'tableRow', 'tableCell', 'tableHeader']);
const markTypes = new Set(['bold', 'italic', 'underline', 'strike', 'code', 'link']);
const inlineParents = new Set(['paragraph', 'heading', 'codeBlock']);

const validString = (value: unknown): value is string => typeof value === 'string' && !/[\u0000\uD800-\uDFFF]/u.test(value);
const numberIn = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

function objectWithKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every((key) => keys.includes(key));
}

function safeLink(value: unknown) {
  if (!validString(value) || value.length > 2048 || /[\s\p{Cc}\\]/u.test(value)) return false;
  if (/^(?:\/(?!\/)|#)/.test(value)) return true;
  if (/^(?:mailto|tel):[^/?#]/i.test(value)) return true;
  if (!/^https?:\/\/[^/]/i.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password;
  } catch {
    return false;
  }
}

function validMarks(value: unknown) {
  if (!Array.isArray(value) || value.length > markTypes.size) return false;
  const seen = new Set<string>();
  for (const mark of value) {
    if (!objectWithKeys(mark, ['type', 'attrs']) || typeof mark.type !== 'string' || !markTypes.has(mark.type) || seen.has(mark.type)) return false;
    seen.add(mark.type);
    if (mark.type === 'link') {
      const attrs = mark.attrs;
      if (!objectWithKeys(attrs, ['href', 'target', 'rel', 'class']) || !safeLink(attrs.href) ||
          (attrs.target != null && attrs.target !== '_blank' && attrs.target !== '_self') ||
          (attrs.rel != null && (!validString(attrs.rel) || !/^(?:noopener|noreferrer|nofollow)(?: (?:noopener|noreferrer|nofollow))*$/.test(attrs.rel))) ||
          attrs.class != null) return false;
      if (attrs.target === '_blank' && (typeof attrs.rel !== 'string' || !attrs.rel.split(' ').includes('noopener'))) return false;
    } else if (mark.attrs !== undefined && !objectWithKeys(mark.attrs, [])) return false;
  }
  return true;
}

function validAttrs(type: string, attrs: unknown) {
  if (attrs === undefined) return true;
  switch (type) {
    case 'heading':
      return objectWithKeys(attrs, ['level']) && (attrs.level === undefined || numberIn(attrs.level, 1, 3));
    case 'orderedList':
      return objectWithKeys(attrs, ['start', 'type']) && (attrs.start === undefined || numberIn(attrs.start, 1, 1_000_000)) &&
        (attrs.type == null || ['1', 'a', 'A', 'i', 'I'].some((option) => option === attrs.type));
    case 'codeBlock':
      return objectWithKeys(attrs, ['language']) && (attrs.language == null || (typeof attrs.language === 'string' && /^[\w+.-]{1,40}$/.test(attrs.language)));
    case 'tableCell':
    case 'tableHeader':
      return objectWithKeys(attrs, ['colspan', 'rowspan', 'colwidth', 'align']) &&
        (attrs.colspan === undefined || numberIn(attrs.colspan, 1, 100)) && (attrs.rowspan === undefined || numberIn(attrs.rowspan, 1, 100)) &&
        (attrs.colwidth == null || (Array.isArray(attrs.colwidth) && attrs.colwidth.length === (attrs.colspan ?? 1) && attrs.colwidth.every((width) => numberIn(width, 0, 10_000)))) &&
        (attrs.align == null || ['left', 'center', 'right', 'justify'].some((option) => option === attrs.align));
    default:
      return objectWithKeys(attrs, []);
  }
}

// Check nesting before the global DTO transformer recursively walks arbitrary JSON.
export function validKnowledgeRequestDepth(value: unknown, depth = 0): boolean {
  if (!value || typeof value !== 'object') return true;
  return depth <= 2 * MAX_DEPTH + 8 && Object.values(value).every((child) => validKnowledgeRequestDepth(child, depth + 1));
}

export function prepareContent(value: unknown = { type: 'doc', content: [{ type: 'paragraph' }] }) {
  const invalid = () => new BadRequestException('Cấu trúc nội dung TipTap không hợp lệ hoặc chứa định dạng không được hỗ trợ.');
  if (!validKnowledgeRequestDepth(value)) throw invalid();
  if (Buffer.byteLength(JSON.stringify(value) ?? '') > MAX_BYTES) {
    throw new PayloadTooLargeException('Nội dung tài liệu tối đa 1 MiB.');
  }

  let nodes = 0;
  function extract(node: unknown, allowed: string[], depth: number, code: boolean): string {
    if (++nodes > MAX_NODES || depth > MAX_DEPTH ||
        !objectWithKeys(node, ['type', 'attrs', 'content', 'text', 'marks']) ||
        typeof node.type !== 'string' || !allowed.includes(node.type) || !validAttrs(node.type, node.attrs)) throw invalid();

    const { type, content, text, marks } = node;
    if (type === 'text') {
      if (!validString(text) || !text.length || content !== undefined || (marks !== undefined && (code || !validMarks(marks)))) throw invalid();
      return text;
    }
    if (text !== undefined || marks !== undefined) throw invalid();
    const allowedChildren = childrenByNode[type];
    if (!allowedChildren) {
      if (content !== undefined) throw invalid();
      return type === 'hardBreak' ? '\n' : '';
    }
    if (content !== undefined && !Array.isArray(content)) throw invalid();
    const entries: unknown[] = content ?? [];
    if ((requireChildren.has(type) && !entries.length) ||
        (type === 'listItem' && (!objectWithKeys(entries[0], ['type', 'attrs', 'content', 'text', 'marks']) || entries[0].type !== 'paragraph'))) throw invalid();
    const separator = inlineParents.has(type) ? '' : type === 'tableRow' ? '\t' : '\n';
    return entries.map((entry) => extract(entry, allowedChildren, depth + 1, type === 'codeBlock')).join(separator);
  }

  const contentText = extract(value, ['doc'], 0, false);
  return { content: value as Prisma.InputJsonObject, contentText };
}
