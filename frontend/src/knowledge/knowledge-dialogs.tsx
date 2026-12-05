import { Folder, FolderInput, LoaderCircle, Trash2, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { getFolderTree } from './knowledge-api';
import type { FolderTreeNode, KnowledgeDocumentSummary, KnowledgeFolder } from './knowledge-api';

const FOLDER_COLORS = [
  '#6366F1',
  '#1D63ED',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#64748B',
];

function Modal({
  title,
  busy,
  onDismiss,
  children,
}: {
  title: string;
  busy: boolean;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="knowledge-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onDismiss();
      }}
      onClick={(event) => {
        if (event.currentTarget === event.target && !busy) onDismiss();
      }}
    >
      <div className="knowledge-dialog-inner">
        <header>
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-button" aria-label="Đóng" onClick={onDismiss} disabled={busy}>
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function FolderDialog({
  folder,
  parentName,
  busy,
  error,
  onDismiss,
  onSave,
}: {
  folder?: KnowledgeFolder;
  parentName?: string;
  busy: boolean;
  error?: string;
  onDismiss: () => void;
  onSave: (values: { name: string; description: string | null; color: string }) => Promise<void>;
}) {
  const [name, setName] = useState(folder?.name ?? '');
  const [description, setDescription] = useState(folder?.description ?? '');
  const [color, setColor] = useState(folder?.color ?? '#6366F1');
  const [localError, setLocalError] = useState('');

  return (
    <Modal title={folder ? 'Chỉnh sửa thư mục' : 'Tạo thư mục mới'} busy={busy} onDismiss={onDismiss}>
      <form
        className="knowledge-dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = name.trim();
          if (!trimmed) {
            setLocalError('Vui lòng nhập tên thư mục.');
            return;
          }
          if (trimmed.length > 150) {
            setLocalError('Tên thư mục tối đa 150 ký tự.');
            return;
          }
          setLocalError('');
          void onSave({
            name: trimmed,
            description: description.trim() ? description.trim() : null,
            color,
          });
        }}
      >
        {!folder && parentName && (
          <p className="knowledge-dialog-context">
            Vị trí: <strong>{parentName}</strong>
          </p>
        )}

        <div className="field">
          <label htmlFor="folder-name-input">Tên thư mục</label>
          <input
            id="folder-name-input"
            type="text"
            placeholder="Ví dụ: Tài liệu API"
            value={name}
            maxLength={150}
            disabled={busy}
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="folder-desc-input">
            Mô tả <span className="muted">(tùy chọn)</span>
          </label>
          <textarea
            id="folder-desc-input"
            rows={2}
            placeholder="Ghi chú ngắn về nội dung thư mục"
            value={description}
            maxLength={10000}
            disabled={busy}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>

        <div className="field">
          <label>Màu thư mục</label>
          <div className="folder-color-row">
            {FOLDER_COLORS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                className={`folder-color-swatch${color.toUpperCase() === swatch ? ' is-selected' : ''}`}
                style={{ backgroundColor: swatch }}
                aria-label={`Chọn màu ${swatch}`}
                aria-pressed={color.toUpperCase() === swatch}
                disabled={busy}
                onClick={() => setColor(swatch)}
              />
            ))}
          </div>
        </div>

        {(localError || error) && (
          <p className="notice notice-error knowledge-dialog-error" role="alert">
            {localError || error}
          </p>
        )}

        <div className="knowledge-dialog-actions">
          <button type="button" className="secondary-button" onClick={onDismiss} disabled={busy}>
            Hủy
          </button>
          <button type="submit" className="primary-button knowledge-primary-btn" disabled={busy}>
            {busy && <LoaderCircle className="spin" size={16} />}
            <span>{busy ? 'Đang lưu…' : folder ? 'Lưu thay đổi' : 'Tạo thư mục'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function DocumentTitleDialog({
  title: dialogTitle,
  initialTitle,
  submitLabel,
  busy,
  error,
  onDismiss,
  onSave,
}: {
  title: string;
  initialTitle?: string;
  submitLabel: string;
  busy: boolean;
  error?: string;
  onDismiss: () => void;
  onSave: (title: string) => Promise<void>;
}) {
  const [docTitle, setDocTitle] = useState(initialTitle ?? '');
  const [localError, setLocalError] = useState('');

  return (
    <Modal title={dialogTitle} busy={busy} onDismiss={onDismiss}>
      <form
        className="knowledge-dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = docTitle.trim();
          if (!trimmed) {
            setLocalError('Vui lòng nhập tiêu đề tài liệu.');
            return;
          }
          if (trimmed.length > 255) {
            setLocalError('Tiêu đề tối đa 255 ký tự.');
            return;
          }
          setLocalError('');
          void onSave(trimmed);
        }}
      >
        <div className="field">
          <label htmlFor="doc-title-input">Tiêu đề tài liệu</label>
          <input
            id="doc-title-input"
            type="text"
            placeholder="Ví dụ: Ghi chú kiến trúc hệ thống"
            value={docTitle}
            maxLength={255}
            disabled={busy}
            autoFocus
            onChange={(event) => setDocTitle(event.target.value)}
          />
        </div>

        {(localError || error) && (
          <p className="notice notice-error knowledge-dialog-error" role="alert">
            {localError || error}
          </p>
        )}

        <div className="knowledge-dialog-actions">
          <button type="button" className="secondary-button" onClick={onDismiss} disabled={busy}>
            Hủy
          </button>
          <button type="submit" className="primary-button knowledge-primary-btn" disabled={busy}>
            {busy && <LoaderCircle className="spin" size={16} />}
            <span>{busy ? 'Đang xử lý…' : submitLabel}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

function flattenTree(
  nodes: FolderTreeNode[],
  excludeId?: string,
  depth = 0,
): { id: string; name: string; depth: number; color: string | null }[] {
  const result: { id: string; name: string; depth: number; color: string | null }[] = [];
  for (const node of nodes) {
    if (node.id === excludeId) continue;
    result.push({ id: node.id, name: node.name, depth, color: node.color });
    if (node.children?.length) {
      result.push(...flattenTree(node.children, excludeId, depth + 1));
    }
  }
  return result;
}

export function MoveItemDialog({
  itemType,
  itemName,
  currentParentId,
  excludeFolderId,
  busy,
  error,
  onDismiss,
  onMove,
}: {
  itemType: 'folder' | 'document';
  itemName: string;
  currentParentId: string | null;
  excludeFolderId?: string;
  busy: boolean;
  error?: string;
  onDismiss: () => void;
  onMove: (targetParentId: string | null) => Promise<void>;
}) {
  const [tree, setTree] = useState<FolderTreeNode[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(currentParentId);

  useEffect(() => {
    const controller = new AbortController();
    void getFolderTree(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setTree(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError('Không tải được cây thư mục.');
      });
    return () => controller.abort();
  }, []);

  const options = tree ? flattenTree(tree, excludeFolderId) : [];

  return (
    <Modal
      title={`Di chuyển ${itemType === 'folder' ? 'thư mục' : 'tài liệu'}`}
      busy={busy}
      onDismiss={onDismiss}
    >
      <div className="knowledge-dialog-form">
        <p className="knowledge-dialog-context">
          Mục đang chọn: <strong>{itemName}</strong>
        </p>

        {loadError ? (
          <p className="notice notice-error" role="alert">
            {loadError}
          </p>
        ) : tree === null ? (
          <p className="muted" role="status">
            Đang tải danh sách thư mục…
          </p>
        ) : (
          <div className="move-folder-list" role="radiogroup" aria-label="Chọn thư mục đích">
            <button
              type="button"
              className={`move-folder-option${selectedId === null ? ' is-selected' : ''}`}
              disabled={busy}
              onClick={() => setSelectedId(null)}
            >
              <FolderInput size={16} />
              <span>Thư mục gốc (Kho kiến thức)</span>
            </button>

            {options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`move-folder-option${selectedId === opt.id ? ' is-selected' : ''}`}
                style={{ paddingLeft: `${0.85 + opt.depth * 1.15}rem` }}
                disabled={busy}
                onClick={() => setSelectedId(opt.id)}
              >
                <Folder size={16} style={{ color: opt.color ?? '#6366F1' }} />
                <span>{opt.name}</span>
              </button>
            ))}
          </div>
        )}

        {error && (
          <p className="notice notice-error knowledge-dialog-error" role="alert">
            {error}
          </p>
        )}

        <div className="knowledge-dialog-actions">
          <button type="button" className="secondary-button" onClick={onDismiss} disabled={busy}>
            Hủy
          </button>
          <button
            type="button"
            className="primary-button knowledge-primary-btn"
            disabled={busy || tree === null || selectedId === currentParentId}
            onClick={() => void onMove(selectedId)}
          >
            {busy && <LoaderCircle className="spin" size={16} />}
            <span>{busy ? 'Đang di chuyển…' : 'Di chuyển tới đây'}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function DeleteKnowledgeDialog({
  itemType,
  itemName,
  busy,
  error,
  onDismiss,
  onConfirm,
}: {
  itemType: 'folder' | 'document';
  itemName: string;
  busy: boolean;
  error?: string;
  onDismiss: () => void;
  onConfirm: () => Promise<void>;
}) {
  return (
    <Modal
      title={`Xóa ${itemType === 'folder' ? 'thư mục' : 'tài liệu'}?`}
      busy={busy}
      onDismiss={onDismiss}
    >
      <div className="knowledge-dialog-form">
        <p className="delete-description">
          Bạn có chắc muốn xóa <strong>{itemName}</strong>?{' '}
          {itemType === 'folder'
            ? 'Thư mục chỉ có thể xóa khi không còn thư mục con hoặc tài liệu bên trong.'
            : 'Hành động này không thể hoàn tác.'}
        </p>

        {error && (
          <p className="notice notice-error knowledge-dialog-error" role="alert">
            {error}
          </p>
        )}

        <div className="knowledge-dialog-actions">
          <button type="button" className="secondary-button" onClick={onDismiss} disabled={busy}>
            Hủy
          </button>
          <button
            type="button"
            className="primary-button knowledge-danger-btn"
            disabled={busy}
            onClick={() => void onConfirm()}
          >
            {busy ? <LoaderCircle className="spin" size={16} /> : <Trash2 size={16} />}
            <span>{busy ? 'Đang xóa…' : 'Xóa'}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}

export type KnowledgeDocumentItem = KnowledgeDocumentSummary;
