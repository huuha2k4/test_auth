import 'katex/dist/katex.min.css';
import { Check, Copy } from 'lucide-react';
import { isValidElement, memo, useState } from 'react';
import type { ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import { Link } from 'react-router-dom';
import rehypeHighlight from 'rehype-highlight';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';

function safeUrlTransform(url: string): string {
  const trimmed = url.trim();
  if (/^(?:https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

function CodeBlock({ className, children }: { className?: string; children: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const match = /language-([a-zA-Z0-9_+-]+)/.exec(className ?? '');
  const language = match?.[1] ?? 'text';
  const rawText = extractText(children).replace(/\n$/, '');

  function handleCopy() {
    void navigator.clipboard?.writeText(rawText).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  }

  return (
    <div className="ai-code-block">
      <div className="ai-code-head">
        <span>{language}</span>
        <button type="button" onClick={handleCopy} aria-label="Sao chép đoạn mã">
          {copied ? <Check size={13} /> : <Copy size={13} />}
          <span>{copied ? 'Đã chép' : 'Copy code'}</span>
        </button>
      </div>
      <pre>
        <code className={className}>{children}</code>
      </pre>
    </div>
  );
}

const AiMarkdown = memo(function AiMarkdown({ content }: { content: string }) {
  return (
    <div className="ai-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex, [rehypeHighlight, { ignoreMissing: true }]]}
        urlTransform={safeUrlTransform}
        components={{
          a({ href, children }) {
            if (!href) return <span>{children}</span>;
            if (/^\/(?!\/)/.test(href)) {
              return <Link to={href}>{children}</Link>;
            }
            const external = /^https?:\/\//i.test(href);
            return (
              <a
                href={href}
                target={external ? '_blank' : undefined}
                rel={external ? 'noopener noreferrer nofollow' : undefined}
              >
                {children}
              </a>
            );
          },
          img({ alt }) {
            return <span className="ai-blocked-img">[Hình ảnh: {alt || 'không tải tự động'}]</span>;
          },
          table({ children }) {
            return (
              <div className="ai-table-wrap">
                <table>{children}</table>
              </div>
            );
          },
          pre({ children }) {
            if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
              return <CodeBlock className={children.props.className}>{children.props.children}</CodeBlock>;
            }
            return <pre>{children}</pre>;
          },
          code({ className, children, ...props }) {
            return (
              <code className={className ? `${className} ai-inline-code` : 'ai-inline-code'} {...props}>
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});

export default AiMarkdown;
