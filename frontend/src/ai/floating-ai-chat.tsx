import { Bot, Maximize2, Minus } from 'lucide-react';
import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import './floating-ai-chat.css';

const AiChat = lazy(() => import('./ai-page').then((module) => ({ default: module.AiChat })));

export function FloatingAiChat({ onAiPage }: { onAiPage: boolean }) {
  const [started, setStarted] = useState(false);
  const [open, setOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string>();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const minimizeRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const titleId = useId();
  const visible = open && !onAiPage;

  useEffect(() => {
    if (onAiPage) setOpen(false);
  }, [onAiPage]);

  useEffect(() => {
    if (visible) minimizeRef.current?.focus();
  }, [visible]);

  function minimize() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  const triggerLabel = visible ? 'Thu gọn chat AI' : 'Mở chat AI';

  return (
    <>
      {!onAiPage && (
        <button
          ref={triggerRef}
          className="floating-ai-trigger"
          type="button"
          aria-label={triggerLabel}
          title={triggerLabel}
          aria-haspopup="dialog"
          aria-expanded={visible}
          aria-controls={started ? panelId : undefined}
          onClick={() => {
            if (visible) {
              minimize();
            } else {
              setStarted(true);
              setOpen(true);
            }
          }}
        >
          <Bot size={27} aria-hidden="true" />
        </button>
      )}

      {started && (
        <section
          id={panelId}
          className="floating-ai-panel"
          role="dialog"
          aria-labelledby={titleId}
          hidden={!visible}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            if ((event.target as HTMLElement).closest('[aria-modal="true"]')) return;
            event.stopPropagation();
            minimize();
          }}
        >
          <header className="floating-ai-header">
            <span className="floating-ai-avatar" aria-hidden="true"><Bot size={20} /></span>
            <h2 id={titleId}>Trợ lý AI</h2>
            <Link
              className="icon-button"
              to={conversationId ? `/ai/${conversationId}` : '/ai'}
              aria-label="Mở trang Trợ lý AI"
              title="Mở trang Trợ lý AI"
            >
              <Maximize2 size={16} />
            </Link>
            <button
              ref={minimizeRef}
              className="icon-button"
              type="button"
              aria-label="Thu gọn khung chat"
              title="Thu gọn khung chat"
              onClick={minimize}
            >
              <Minus size={19} />
            </button>
          </header>
          <Suspense fallback={<p className="ai-loading-shell" role="status">Đang tải trợ lý AI…</p>}>
            <AiChat
              compact
              visible={visible}
              conversationId={conversationId}
              onConversationChange={setConversationId}
            />
          </Suspense>
        </section>
      )}
    </>
  );
}
