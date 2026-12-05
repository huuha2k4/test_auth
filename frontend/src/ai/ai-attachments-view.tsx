import { Download, ImageOff, RefreshCw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AiAttachment } from './ai-api';
import {
  getCachedAttachmentUrl,
  invalidateAttachmentUrl,
  resolveAttachmentUrl,
} from './ai-attachment-cache';

type LightboxItem = {
  attachment: AiAttachment;
  url: string;
};

function AttachmentThumb({
  conversationId,
  attachment,
  single,
  onOpen,
}: {
  conversationId: string;
  attachment: AiAttachment;
  single: boolean;
  onOpen: (item: LightboxItem) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const retriedExpiredRef = useRef(false);

  const [inView, setInView] = useState(false);
  const [url, setUrl] = useState<string | null>(() => getCachedAttachmentUrl(attachment.id));
  const [imgLoaded, setImgLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || inView) return;

    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '140px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [inView]);

  useEffect(() => {
    if (!inView) return;
    let active = true;
    setFailed(false);

    const force = reloadTick > 0;
    void resolveAttachmentUrl(conversationId, attachment.id, force)
      .then((resolved) => {
        if (active) setUrl(resolved);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
    };
  }, [inView, conversationId, attachment.id, reloadTick]);

  function handleImageError() {
    if (!retriedExpiredRef.current) {
      retriedExpiredRef.current = true;
      invalidateAttachmentUrl(attachment.id);
      setImgLoaded(false);
      setReloadTick((t) => t + 1);
      return;
    }
    setFailed(true);
  }

  return (
    <div
      ref={containerRef}
      className={`ai-att-thumb${single ? ' is-single' : ''}`}
    >
      {failed ? (
        <div className="ai-att-error">
          <ImageOff size={18} />
          <span>Không tải được ảnh</span>
          <button
            type="button"
            onClick={() => {
              retriedExpiredRef.current = false;
              setImgLoaded(false);
              setReloadTick((t) => t + 1);
            }}
            aria-label={`Tải lại ${attachment.fileName}`}
          >
            <RefreshCw size={13} />
            <span>Thử lại</span>
          </button>
        </div>
      ) : (
        <>
          {(!url || !imgLoaded) && <div className="ai-att-skeleton" aria-hidden="true" />}
          {url && (
            <button
              type="button"
              className="ai-att-open-btn"
              onClick={() => onOpen({ attachment, url })}
              aria-label={`Xem ảnh ${attachment.fileName}`}
            >
              <img
                src={url}
                alt={attachment.fileName}
                loading="lazy"
                className={imgLoaded ? 'is-loaded' : undefined}
                onLoad={() => setImgLoaded(true)}
                onError={handleImageError}
              />
            </button>
          )}
        </>
      )}
    </div>
  );
}

export function AiAttachmentGallery({
  conversationId,
  attachments,
}: {
  conversationId: string;
  attachments: AiAttachment[];
}) {
  const [lightbox, setLightbox] = useState<LightboxItem | null>(null);

  useEffect(() => {
    if (!lightbox) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setLightbox(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox]);

  if (!attachments.length) return null;
  const single = attachments.length === 1;

  return (
    <>
      <div className={`ai-att-gallery${single ? ' is-single' : ' is-grid'}`}>
        {attachments.map((att) => (
          <AttachmentThumb
            key={att.id}
            conversationId={conversationId}
            attachment={att}
            single={single}
            onOpen={setLightbox}
          />
        ))}
      </div>

      {lightbox && (
        <div
          className="ai-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.attachment.fileName}
          onClick={(event) => {
            if (event.target === event.currentTarget) setLightbox(null);
          }}
        >
          <div className="ai-lightbox-bar">
            <span className="ai-lightbox-name">{lightbox.attachment.fileName}</span>
            <div className="ai-lightbox-actions">
              <a
                href={lightbox.url}
                download={lightbox.attachment.fileName}
                target="_blank"
                rel="noopener noreferrer"
                className="ai-lightbox-btn"
                aria-label="Tải ảnh xuống"
                title="Tải ảnh"
              >
                <Download size={18} />
              </a>
              <button
                type="button"
                className="ai-lightbox-btn"
                onClick={() => setLightbox(null)}
                aria-label="Đóng xem ảnh"
                title="Đóng"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          <img
            src={lightbox.url}
            alt={lightbox.attachment.fileName}
            className="ai-lightbox-img"
            onClick={() => setLightbox(null)}
          />
        </div>
      )}
    </>
  );
}
