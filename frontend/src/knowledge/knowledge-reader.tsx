import { Check, Copy, List, WrapText } from 'lucide-react';
import { Fragment, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { TipTapDoc, TipTapMark, TipTapNode } from './knowledge-api';

export type TocHeading = {
  id: string;
  level: 1 | 2 | 3;
  text: string;
};

function nodePlainText(node: TipTapNode): string {
  if (node.text) return node.text;
  if (!node.content?.length) return '';
  return node.content.map(nodePlainText).join('');
}

function slugify(text: string, index: number) {
  const base = text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return base ? `${base}-${index}` : `heading-${index}`;
}

export function extractHeadings(doc: TipTapDoc): TocHeading[] {
  const headings: TocHeading[] = [];
  let idx = 0;

  for (const node of doc.content ?? []) {
    if (node.type === 'heading') {
      const rawLevel = Number(node.attrs?.level ?? 1);
      const level = (rawLevel >= 1 && rawLevel <= 3 ? rawLevel : 1) as 1 | 2 | 3;
      const text = nodePlainText(node).trim();
      if (text) {
        idx += 1;
        headings.push({ id: slugify(text, idx), level, text });
      }
    }
  }

  return headings;
}

function isSafeHref(href: unknown): href is string {
  if (typeof href !== 'string') return false;
  const trimmed = href.trim();
  return /^(?:https?:\/\/|mailto:|tel:|\/|#)/i.test(trimmed);
}

function renderTextWithMarks(text: string, marks: TipTapMark[] | undefined, key: string): ReactNode {
  if (!marks?.length) return text;

  return marks.reduce<ReactNode>((acc, mark, idx) => {
    const markKey = `${key}-m${idx}`;
    switch (mark.type) {
      case 'bold':
        return <strong key={markKey}>{acc}</strong>;
      case 'italic':
        return <em key={markKey}>{acc}</em>;
      case 'underline':
        return <u key={markKey}>{acc}</u>;
      case 'strike':
        return <s key={markKey}>{acc}</s>;
      case 'code':
        return (
          <code key={markKey} className="knowledge-inline-code">
            {acc}
          </code>
        );
      case 'link': {
        const href = mark.attrs?.href;
        if (!isSafeHref(href)) return acc;
        if (/^\/(?!\/)/.test(href)) {
          return (
            <Link key={markKey} to={href}>
              {acc}
            </Link>
          );
        }
        const external = /^https?:\/\//i.test(href);
        return (
          <a
            key={markKey}
            href={href}
            target={external ? '_blank' : undefined}
            rel={external ? 'noopener noreferrer' : undefined}
          >
            {acc}
          </a>
        );
      }
      default:
        return acc;
    }
  }, text);
}

function CodeBlockView({ code, language }: { code: string; language?: string | null }) {
  const [copied, setCopied] = useState(false);
  const [wrapped, setWrapped] = useState(true);

  function handleCopy() {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  }

  return (
    <div className="knowledge-code-wrap">
      <div className="knowledge-code-head">
        <span>{language || 'Code'}</span>
        <div className="knowledge-code-actions">
          <button
            type="button"
            className={wrapped ? 'is-active' : undefined}
            onClick={() => setWrapped((prev) => !prev)}
            title={wrapped ? 'Cuộn ngang' : 'Tự xuống dòng'}
          >
            <WrapText size={13} />
            <span>{wrapped ? 'Xuống dòng' : 'Cuộn ngang'}</span>
          </button>
          <button type="button" onClick={handleCopy} title="Sao chép mã">
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? 'Đã chép' : 'Sao chép'}</span>
          </button>
        </div>
      </div>
      <pre className={`knowledge-code-block${wrapped ? ' is-wrapped' : ''}`}>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderNodes(
  nodes: TipTapNode[] | undefined,
  headingIds: Map<TipTapNode, string>,
  prefix: string,
): ReactNode {
  if (!nodes?.length) return null;

  return nodes.map((node, index) => {
    const key = `${prefix}-${index}`;

    switch (node.type) {
      case 'text':
        return <Fragment key={key}>{renderTextWithMarks(node.text ?? '', node.marks, key)}</Fragment>;

      case 'hardBreak':
        return <br key={key} />;

      case 'paragraph': {
        const children = renderNodes(node.content, headingIds, key);
        return <p key={key}>{children || <br />}</p>;
      }

      case 'heading': {
        const level = Number(node.attrs?.level ?? 1);
        const id = headingIds.get(node);
        const children = renderNodes(node.content, headingIds, key);
        if (level === 1) return <h1 key={key} id={id}>{children}</h1>;
        if (level === 2) return <h2 key={key} id={id}>{children}</h2>;
        return <h3 key={key} id={id}>{children}</h3>;
      }

      case 'bulletList':
        return <ul key={key}>{renderNodes(node.content, headingIds, key)}</ul>;

      case 'orderedList':
        return (
          <ol key={key} start={typeof node.attrs?.start === 'number' ? node.attrs.start : undefined}>
            {renderNodes(node.content, headingIds, key)}
          </ol>
        );

      case 'listItem':
        return <li key={key}>{renderNodes(node.content, headingIds, key)}</li>;

      case 'blockquote':
        return <blockquote key={key}>{renderNodes(node.content, headingIds, key)}</blockquote>;

      case 'codeBlock': {
        const lang = typeof node.attrs?.language === 'string' ? node.attrs.language : null;
        return <CodeBlockView key={key} code={nodePlainText(node)} language={lang} />;
      }

      case 'horizontalRule':
        return <hr key={key} />;

      case 'table':
        return (
          <div key={key} className="knowledge-table-wrap">
            <table>
              <tbody>{renderNodes(node.content, headingIds, key)}</tbody>
            </table>
          </div>
        );

      case 'tableRow':
        return <tr key={key}>{renderNodes(node.content, headingIds, key)}</tr>;

      case 'tableHeader':
        return (
          <th
            key={key}
            colSpan={typeof node.attrs?.colspan === 'number' ? node.attrs.colspan : undefined}
            rowSpan={typeof node.attrs?.rowspan === 'number' ? node.attrs.rowspan : undefined}
          >
            {renderNodes(node.content, headingIds, key)}
          </th>
        );

      case 'tableCell':
        return (
          <td
            key={key}
            colSpan={typeof node.attrs?.colspan === 'number' ? node.attrs.colspan : undefined}
            rowSpan={typeof node.attrs?.rowspan === 'number' ? node.attrs.rowspan : undefined}
          >
            {renderNodes(node.content, headingIds, key)}
          </td>
        );

      default:
        return node.content ? <div key={key}>{renderNodes(node.content, headingIds, key)}</div> : null;
    }
  });
}

export function KnowledgeReader({ title, doc }: { title: string; doc: TipTapDoc }) {
  const headings = extractHeadings(doc);
  const headingIds = new Map<TipTapNode, string>();
  let hIdx = 0;

  for (const node of doc.content ?? []) {
    if (node.type === 'heading' && nodePlainText(node).trim()) {
      const target = headings[hIdx];
      if (target) headingIds.set(node, target.id);
      hIdx += 1;
    }
  }

  const showToc = headings.length >= 2;
  const isEmptyDoc =
    !doc.content?.length ||
    (doc.content.length === 1 && doc.content[0].type === 'paragraph' && !doc.content[0].content?.length);

  return (
    <div className={`knowledge-reader-layout${showToc ? ' has-toc' : ''}`}>
      <article className="knowledge-prose">
        <h1 className="knowledge-doc-main-title">{title}</h1>
        {isEmptyDoc ? (
          <p className="muted">Tài liệu này chưa có nội dung. Nhấn "Chỉnh sửa" để bắt đầu viết.</p>
        ) : (
          renderNodes(doc.content, headingIds, 'root')
        )}
      </article>

      {showToc && (
        <aside className="knowledge-toc" aria-label="Mục lục tài liệu">
          <div className="knowledge-toc-head">
            <List size={15} />
            <span>Mục lục</span>
          </div>
          <nav>
            {headings.map((h) => (
              <a key={h.id} href={`#${h.id}`} className={`toc-level-${h.level}`}>
                {h.text}
              </a>
            ))}
          </nav>
        </aside>
      )}
    </div>
  );
}
