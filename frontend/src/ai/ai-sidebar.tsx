import {
  EllipsisVertical,
  MessageSquarePlus,
  PanelLeftClose,
  Pencil,
  Pin,
  PinOff,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { AiConversation } from './ai-api';

type TimeGroup = 'Hôm nay' | 'Hôm qua' | '7 ngày trước' | 'Cũ hơn';

const convTimeFormat = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
const convDateTimeFormat = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit',
  hour12: false,
});

function formatConvCreatedAt(isoDate: string) {
  const date = new Date(isoDate);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  return sameDay ? convTimeFormat.format(date) : convDateTimeFormat.format(date);
}

function getTimeGroup(isoDate: string): TimeGroup {
  const date = new Date(isoDate);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.floor((startOfToday - startOfTarget) / 86_400_000);

  if (diffDays <= 0) return 'Hôm nay';
  if (diffDays === 1) return 'Hôm qua';
  if (diffDays <= 7) return '7 ngày trước';
  return 'Cũ hơn';
}

function ConversationRow({
  conv,
  active,
  busy,
  onSelect,
  onRename,
  onTogglePin,
  onDelete,
}: {
  conv: AiConversation;
  active: boolean;
  busy: boolean;
  onSelect: (id: string) => void;
  onRename: (conv: AiConversation) => void;
  onTogglePin: (conv: AiConversation) => void;
  onDelete: (conv: AiConversation) => void;
}) {
  const menuRef = useRef<HTMLDetailsElement>(null);

  return (
    <div className={`ai-conv-item${active ? ' is-active' : ''}`}>
      <button type="button" className="ai-conv-link" onClick={() => onSelect(conv.id)} title={conv.title}>
        <span className="ai-conv-title">{conv.title}</span>
        <small className="ai-conv-time">{formatConvCreatedAt(conv.createdAt)}</small>
      </button>

      <details
        ref={menuRef}
        className="ai-conv-menu"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
        }}
      >
        <summary aria-label={`Thao tác với ${conv.title}`}>
          <EllipsisVertical size={15} />
        </summary>
        <div className="ai-conv-popover">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (menuRef.current) menuRef.current.open = false;
              onRename(conv);
            }}
          >
            <Pencil size={14} /> Đổi tên
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (menuRef.current) menuRef.current.open = false;
              onTogglePin(conv);
            }}
          >
            {conv.isPinned ? <PinOff size={14} /> : <Pin size={14} />}
            <span>{conv.isPinned ? 'Bỏ ghim' : 'Ghim'}</span>
          </button>
          <button
            type="button"
            className="is-danger"
            disabled={busy}
            onClick={() => {
              if (menuRef.current) menuRef.current.open = false;
              onDelete(conv);
            }}
          >
            <Trash2 size={14} /> Xóa
          </button>
        </div>
      </details>
    </div>
  );
}

export function AiConversationSidebar({
  conversations,
  total,
  loading,
  loadingMore,
  activeId,
  searchQuery,
  busy,
  isMobile,
  onSearchChange,
  onNewChat,
  onSelectConversation,
  onRename,
  onTogglePin,
  onDelete,
  onLoadMore,
  onClose,
}: {
  conversations: AiConversation[];
  total: number;
  loading: boolean;
  loadingMore: boolean;
  activeId?: string;
  searchQuery: string;
  busy: boolean;
  isMobile: boolean;
  onSearchChange: (q: string) => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRename: (conv: AiConversation) => void;
  onTogglePin: (conv: AiConversation) => void;
  onDelete: (conv: AiConversation) => void;
  onLoadMore: () => void;
  onClose: () => void;
}) {
  const pinned = conversations.filter((c) => c.isPinned);
  const unpinned = conversations.filter((c) => !c.isPinned);

  const grouped = new Map<TimeGroup, AiConversation[]>([
    ['Hôm nay', []],
    ['Hôm qua', []],
    ['7 ngày trước', []],
    ['Cũ hơn', []],
  ]);

  for (const conv of unpinned) {
    const group = getTimeGroup(conv.updatedAt);
    grouped.get(group)?.push(conv);
  }

  return (
    <div className="ai-sidebar-inner">
      <div className="ai-sidebar-top">
        <button type="button" className="ai-new-chat-btn" onClick={onNewChat}>
          <MessageSquarePlus size={16} />
          <span>Cuộc trò chuyện mới</span>
        </button>

        <button
          type="button"
          className="icon-button ai-sidebar-close"
          onClick={onClose}
          aria-label={isMobile ? 'Đóng lịch sử hội thoại' : 'Thu gọn lịch sử hội thoại'}
          title={isMobile ? 'Đóng' : 'Thu gọn'}
        >
          {isMobile ? <X size={17} /> : <PanelLeftClose size={17} />}
        </button>
      </div>

      <label className="ai-conv-search">
        <Search size={14} aria-hidden="true" />
        <input
          type="search"
          placeholder="Tìm kiếm hội thoại..."
          aria-label="Tìm kiếm hội thoại"
          value={searchQuery}
          maxLength={200}
          onChange={(event) => onSearchChange(event.target.value)}
        />
        {searchQuery && (
          <button type="button" className="ai-search-clear" aria-label="Xóa tìm kiếm" onClick={() => onSearchChange('')}>
            <X size={13} />
          </button>
        )}
      </label>

      <div className="ai-conv-list">
        {loading ? (
          <p className="ai-conv-empty" role="status">
            Đang tải hội thoại…
          </p>
        ) : conversations.length === 0 ? (
          <p className="ai-conv-empty">
            {searchQuery ? 'Không tìm thấy hội thoại phù hợp.' : 'Chưa có cuộc trò chuyện nào.'}
          </p>
        ) : (
          <>
            {pinned.length > 0 && (
              <div className="ai-conv-group">
                <div className="ai-conv-group-label">
                  <Pin size={12} />
                  <span>Đã ghim</span>
                </div>
                {pinned.map((conv) => (
                  <ConversationRow
                    key={conv.id}
                    conv={conv}
                    active={conv.id === activeId}
                    busy={busy}
                    onSelect={onSelectConversation}
                    onRename={onRename}
                    onTogglePin={onTogglePin}
                    onDelete={onDelete}
                  />
                ))}
              </div>
            )}

            {Array.from(grouped.entries()).map(([label, items]) =>
              items.length > 0 ? (
                <div key={label} className="ai-conv-group">
                  <div className="ai-conv-group-label">{label}</div>
                  {items.map((conv) => (
                    <ConversationRow
                      key={conv.id}
                      conv={conv}
                      active={conv.id === activeId}
                      busy={busy}
                      onSelect={onSelectConversation}
                      onRename={onRename}
                      onTogglePin={onTogglePin}
                      onDelete={onDelete}
                    />
                  ))}
                </div>
              ) : null,
            )}

            {conversations.length < total && (
              <button
                type="button"
                className="secondary-button ai-load-more-convs"
                disabled={loadingMore}
                onClick={onLoadMore}
              >
                {loadingMore ? 'Đang tải…' : 'Tải thêm hội thoại'}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function RenameConversationDialog({
  conversation,
  busy,
  error,
  onClose,
  onSave,
}: {
  conversation: AiConversation;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (title: string) => Promise<void>;
}) {
  const [title, setTitle] = useState(conversation.title);
  const [localError, setLocalError] = useState('');

  return (
    <div className="ai-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="ai-rename-title">
      <div className="ai-modal-card">
        <header>
          <h2 id="ai-rename-title">Đổi tên cuộc trò chuyện</h2>
          <button type="button" className="icon-button" onClick={onClose} disabled={busy} aria-label="Đóng">
            <X size={17} />
          </button>
        </header>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = title.trim();
            if (!trimmed) {
              setLocalError('Vui lòng nhập tên cuộc trò chuyện.');
              return;
            }
            setLocalError('');
            void onSave(trimmed);
          }}
        >
          <input
            type="text"
            value={title}
            maxLength={255}
            disabled={busy}
            autoFocus
            onChange={(event) => setTitle(event.target.value)}
          />
          {(localError || error) && (
            <p className="notice notice-error" role="alert">
              {localError || error}
            </p>
          )}
          <div className="ai-modal-actions">
            <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>
              Hủy
            </button>
            <button type="submit" className="primary-button ai-primary-btn" disabled={busy}>
              {busy ? 'Đang lưu…' : 'Lưu'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function DeleteConversationDialog({
  conversation,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  conversation: AiConversation;
  busy: boolean;
  error: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  return (
    <div className="ai-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="ai-delete-title">
      <div className="ai-modal-card">
        <header>
          <h2 id="ai-delete-title">Xóa cuộc trò chuyện?</h2>
          <button type="button" className="icon-button" onClick={onClose} disabled={busy} aria-label="Đóng">
            <X size={17} />
          </button>
        </header>
        <p className="muted">
          Bạn có chắc muốn xóa <strong>{conversation.title}</strong>? Toàn bộ tin nhắn trong cuộc trò chuyện sẽ bị xóa.
        </p>
        {error && (
          <p className="notice notice-error" role="alert">
            {error}
          </p>
        )}
        <div className="ai-modal-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>
            Hủy
          </button>
          <button
            type="button"
            className="primary-button ai-danger-btn"
            disabled={busy}
            onClick={() => void onConfirm()}
          >
            {busy ? 'Đang xóa…' : 'Xóa'}
          </button>
        </div>
      </div>
    </div>
  );
}
