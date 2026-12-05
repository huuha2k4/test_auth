import { AlertCircle, RotateCcw, Sparkles } from 'lucide-react';
import { lazy, memo, Suspense } from 'react';
import type { AiMessage } from './ai-api';
import { AiAttachmentGallery } from './ai-attachments-view';

const AiMarkdown = lazy(() => import('./ai-markdown'));

function failedMessageCopy(errorCode: string | null) {
  switch (errorCode) {
    case 'AI_GEMINI_RATE_LIMIT':
    case 'AI_RATE_LIMIT':
      return 'Hệ thống đang đạt giới hạn lượt gọi. Vui lòng đợi một chút rồi thử lại.';
    case 'AI_GEMINI_TIMEOUT':
    case 'AI_TURN_EXPIRED':
      return 'AI phản hồi quá thời gian chờ. Bạn có thể bấm Thử lại.';
    case 'AI_GEMINI_BLOCKED':
      return 'Nội dung không thể xử lý do chính sách an toàn. Bạn có thể chỉnh câu hỏi và gửi lại.';
    case 'AI_CONTEXT_LIMIT':
      return 'Ngữ cảnh hoặc câu hỏi vượt quá giới hạn token. Hãy rút gọn hoặc tạo cuộc trò chuyện mới.';
    case 'AI_IMAGE_MODEL':
      return 'Model hiện tại không hỗ trợ phân tích hình ảnh. Hãy chuyển sang model hỗ trợ ảnh.';
    case 'AI_ATTACHMENT_NOT_FOUND':
    case 'AI_ATTACHMENT_EXPIRED':
      return 'Hình ảnh đính kèm không còn khả dụng. Vui lòng tạo lượt gửi mới.';
    case 'AI_STORAGE_UNAVAILABLE':
      return 'Kho lưu trữ ảnh đang tạm gián đoạn. Bạn có thể bấm Thử lại.';
    case 'AI_GEMINI_EMPTY':
      return 'AI chưa trả về nội dung phù hợp. Bạn có thể bấm Thử lại.';
    default:
      return 'Không thể nhận phản hồi từ AI. Bạn có thể bấm Thử lại.';
  }
}

export const AiMessageItem = memo(function AiMessageItem({
  message,
  optimisticImages,
  pendingLabel,
  retrying,
  retryDisabledReason,
  onRetry,
}: {
  message: AiMessage;
  optimisticImages?: string[];
  pendingLabel?: string;
  retrying: boolean;
  retryDisabledReason?: string;
  onRetry: (messageId: string) => void;
}) {
  if (message.role === 'user') {
    const attachments = message.attachments ?? [];
    const hasOptimisticImages = (optimisticImages?.length ?? 0) > 0;
    const hasText = message.content.trim().length > 0;

    return (
      <div className="ai-msg-row is-user">
        <div className="ai-user-bubble">
          {attachments.length > 0 ? (
            <AiAttachmentGallery conversationId={message.conversationId} attachments={attachments} />
          ) : hasOptimisticImages ? (
            <div className={`ai-att-gallery${optimisticImages!.length === 1 ? ' is-single' : ' is-grid'}`}>
              {optimisticImages!.map((src, idx) => (
                <div key={src + idx} className={`ai-att-thumb${optimisticImages!.length === 1 ? ' is-single' : ''}`}>
                  <img src={src} alt={`Ảnh đính kèm ${idx + 1}`} className="is-loaded" />
                </div>
              ))}
            </div>
          ) : null}

          {hasText && <div className="ai-user-text">{message.content}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="ai-msg-row is-model">
      <span className="ai-avatar-badge" aria-hidden="true">
        <Sparkles size={15} />
      </span>

      <div className="ai-model-body">
        {message.status === 'pending' ? (
          <div className="ai-thinking" role="status" aria-live="polite">
            <span className="ai-thinking-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span>{pendingLabel || 'AI đang trả lời...'}</span>
          </div>
        ) : message.status === 'failed' ? (
          <div className="ai-failed-box" role="alert">
            <div className="ai-failed-msg">
              <AlertCircle size={16} />
              <span>{failedMessageCopy(message.errorCode)}</span>
            </div>
            {message.errorCode !== 'AI_GEMINI_BLOCKED' &&
              message.errorCode !== 'AI_CONTEXT_LIMIT' &&
              message.errorCode !== 'AI_ATTACHMENT_NOT_FOUND' &&
              message.errorCode !== 'AI_ATTACHMENT_EXPIRED' && (
                <div className="ai-failed-actions">
                  <button
                    type="button"
                    className="secondary-button ai-retry-btn"
                    disabled={retrying || !!retryDisabledReason}
                    onClick={() => onRetry(message.id)}
                  >
                    <RotateCcw size={14} className={retrying ? 'spin' : undefined} />
                    <span>{retrying ? 'Đang thử lại…' : 'Thử lại'}</span>
                  </button>
                  {retryDisabledReason && <small className="muted">{retryDisabledReason}</small>}
                </div>
              )}
          </div>
        ) : (
          <Suspense fallback={<div className="ai-markdown-fallback">{message.content}</div>}>
            <AiMarkdown content={message.content} />
          </Suspense>
        )}
      </div>
    </div>
  );
});
