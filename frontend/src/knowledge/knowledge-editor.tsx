import Link from '@tiptap/extension-link';
import { Table } from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import Underline from '@tiptap/extension-underline';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import axios from 'axios';
import {
  AlertTriangle,
  Bold,
  Check,
  Code,
  FileCode2,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  LoaderCircle,
  Minus,
  Quote,
  Redo2,
  Save,
  Strikethrough,
  Table2,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  Unlink,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '../api';
import { getDocument, updateDocument } from './knowledge-api';
import type { KnowledgeDocumentDetail, TipTapDoc } from './knowledge-api';

type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict';

const saveTimeFormat = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' });

function normalizeLinkUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^(?:https?:\/\/|mailto:|tel:|\/|#)/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export default function KnowledgeEditor({
  document: initialDoc,
  onDocumentSynced,
  onDirtyChange,
}: {
  document: KnowledgeDocumentDetail;
  onDocumentSynced: (updated: KnowledgeDocumentDetail) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [title, setTitle] = useState(initialDoc.title);
  const [version, setVersion] = useState(initialDoc.version);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [saveError, setSaveError] = useState('');
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(() => new Date(initialDoc.updatedAt));
  const [conflictDoc, setConflictDoc] = useState<KnowledgeDocumentDetail | null>(null);

  const [linkOpen, setLinkOpen] = useState(false);
  const [linkInput, setLinkInput] = useState('');

  const lastSavedTitleRef = useRef(initialDoc.title);
  const lastSavedJsonRef = useRef(JSON.stringify(initialDoc.content));
  const latestTitleRef = useRef(initialDoc.title);
  const versionRef = useRef(initialDoc.version);
  const inFlightRef = useRef(false);
  const pendingFollowUpRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: false,
        underline: false,
      }),
      Underline,
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          rel: 'noopener noreferrer nofollow',
          target: '_blank',
        },
      }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: initialDoc.content,
    onUpdate: () => {
      scheduleAutosave();
    },
  });

  const hasUnsavedChanges = useCallback(() => {
    if (!editor) return false;
    const currentTitle = latestTitleRef.current.trim();
    const currentJson = JSON.stringify(editor.getJSON());
    return (
      currentTitle !== lastSavedTitleRef.current ||
      currentJson !== lastSavedJsonRef.current
    );
  }, [editor]);

  const performSave = useCallback(
    async (overrideVersion?: string) => {
      if (!editor) return;
      const trimmedTitle = latestTitleRef.current.trim();
      if (!trimmedTitle) {
        setSaveState('error');
        setSaveError('Tiêu đề tài liệu không được để trống.');
        return;
      }

      const contentObj = editor.getJSON() as TipTapDoc;
      const contentJson = JSON.stringify(contentObj);
      const activeVersion = overrideVersion ?? versionRef.current;

      if (
        !overrideVersion &&
        trimmedTitle === lastSavedTitleRef.current &&
        contentJson === lastSavedJsonRef.current
      ) {
        setSaveState('saved');
        onDirtyChange?.(false);
        return;
      }

      if (inFlightRef.current) {
        pendingFollowUpRef.current = true;
        return;
      }

      inFlightRef.current = true;
      pendingFollowUpRef.current = false;
      setSaveState('saving');
      setSaveError('');

      try {
        const saved = await updateDocument(initialDoc.id, {
          version: activeVersion,
          title: trimmedTitle,
          content: contentObj,
        });

        versionRef.current = saved.version;
        setVersion(saved.version);
        lastSavedTitleRef.current = saved.title;
        lastSavedJsonRef.current = contentJson;
        setConflictDoc(null);
        setLastSavedAt(new Date(saved.updatedAt));
        setSaveState('saved');
        onDirtyChange?.(false);
        onDocumentSynced({
          ...saved,
          content: contentObj,
        });
      } catch (error) {
        if (axios.isAxiosError(error) && error.response?.status === 409) {
          setSaveState('conflict');
          setSaveError('Tài liệu đã được chỉnh sửa ở nơi khác (xung đột phiên bản).');
          try {
            const serverDoc = await getDocument(initialDoc.id);
            setConflictDoc(serverDoc);
          } catch {
            // Keep conflict state even if fetching server doc fails
          }
        } else {
          setSaveState('error');
          setSaveError(errorMessage(error));
        }
      } finally {
        inFlightRef.current = false;
        if (pendingFollowUpRef.current) {
          pendingFollowUpRef.current = false;
          void performSave();
        }
      }
    },
    [editor, initialDoc.id, onDirtyChange, onDocumentSynced],
  );

  const scheduleAutosave = useCallback(() => {
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
    }
    if (saveState === 'conflict') return;

    const dirty = hasUnsavedChanges();
    onDirtyChange?.(dirty);
    if (!dirty) {
      setSaveState('saved');
      return;
    }

    setSaveState('dirty');
    debounceTimerRef.current = window.setTimeout(() => {
      void performSave();
    }, 1200);
  }, [hasUnsavedChanges, onDirtyChange, performSave, saveState]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
    };
  }, []);

  useEffect(() => {
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      if (hasUnsavedChanges() || inFlightRef.current) {
        event.preventDefault();
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  function handleTitleChange(nextTitle: string) {
    setTitle(nextTitle);
    latestTitleRef.current = nextTitle;
    scheduleAutosave();
  }

  function applyLink() {
    if (!editor) return;
    const normalized = normalizeLinkUrl(linkInput);
    if (!normalized) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run();
    }
    setLinkOpen(false);
    setLinkInput('');
  }

  function acceptServerVersion() {
    if (!conflictDoc || !editor) return;
    setTitle(conflictDoc.title);
    latestTitleRef.current = conflictDoc.title;
    versionRef.current = conflictDoc.version;
    setVersion(conflictDoc.version);
    lastSavedTitleRef.current = conflictDoc.title;
    lastSavedJsonRef.current = JSON.stringify(conflictDoc.content);
    editor.commands.setContent(conflictDoc.content);
    setConflictDoc(null);
    setSaveError('');
    setSaveState('saved');
    onDirtyChange?.(false);
    onDocumentSynced(conflictDoc);
  }

  function overwriteWithLocalDraft() {
    if (!conflictDoc) return;
    void performSave(conflictDoc.version);
  }

  if (!editor) {
    return (
      <div className="knowledge-empty" role="status">
        Đang khởi tạo trình soạn thảo…
      </div>
    );
  }

  const inTable = editor.isActive('table');

  return (
    <div className="knowledge-editor-wrap" data-version={version}>
      <div className="knowledge-editor-status-bar">
        <div className={`editor-save-pill is-${saveState}`} role="status" aria-live="polite">
          {saveState === 'saving' && (
            <>
              <LoaderCircle size={14} className="spin" />
              <span>Đang lưu…</span>
            </>
          )}
          {saveState === 'saved' && (
            <>
              <Check size={14} />
              <span>{lastSavedAt ? `Đã lưu lúc ${saveTimeFormat.format(lastSavedAt)}` : 'Đã lưu'}</span>
            </>
          )}
          {saveState === 'dirty' && <span>Có thay đổi chưa lưu…</span>}
          {saveState === 'error' && (
            <>
              <AlertTriangle size={14} />
              <span>{saveError || 'Lưu thất bại'}</span>
            </>
          )}
          {saveState === 'conflict' && (
            <>
              <AlertTriangle size={14} />
              <span>Xung đột phiên bản</span>
            </>
          )}
        </div>

        <button
          type="button"
          className="secondary-button editor-manual-save"
          disabled={saveState === 'saving'}
          onClick={() => void performSave()}
        >
          <Save size={15} />
          <span>Lưu ngay</span>
        </button>
      </div>

      {saveState === 'conflict' && (
        <div className="knowledge-conflict-banner" role="alert">
          <div>
            <strong>Xung đột phiên bản (409)</strong>
            <p>
              Tài liệu đã được cập nhật từ phiên bản khác. Bạn có thể tải bản mới từ máy chủ hoặc ghi đè bằng nội dung
              đang soạn.
            </p>
          </div>
          <div className="knowledge-conflict-actions">
            {conflictDoc && (
              <button type="button" className="secondary-button" onClick={acceptServerVersion}>
                Tải bản máy chủ
              </button>
            )}
            {conflictDoc && (
              <button type="button" className="primary-button knowledge-primary-btn" onClick={overwriteWithLocalDraft}>
                Ghi đè bằng bản của tôi
              </button>
            )}
          </div>
        </div>
      )}

      <div className="knowledge-editor-toolbar" role="toolbar" aria-label="Định dạng văn bản">
        <div className="toolbar-group">
          <button
            type="button"
            title="Hoàn tác"
            aria-label="Hoàn tác"
            disabled={!editor.can().undo()}
            onClick={() => editor.chain().focus().undo().run()}
          >
            <Undo2 size={16} />
          </button>
          <button
            type="button"
            title="Làm lại"
            aria-label="Làm lại"
            disabled={!editor.can().redo()}
            onClick={() => editor.chain().focus().redo().run()}
          >
            <Redo2 size={16} />
          </button>
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            className={editor.isActive('heading', { level: 1 }) ? 'is-active' : undefined}
            title="Tiêu đề 1"
            aria-label="Tiêu đề 1"
            onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          >
            <Heading1 size={16} />
          </button>
          <button
            type="button"
            className={editor.isActive('heading', { level: 2 }) ? 'is-active' : undefined}
            title="Tiêu đề 2"
            aria-label="Tiêu đề 2"
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          >
            <Heading2 size={16} />
          </button>
          <button
            type="button"
            className={editor.isActive('heading', { level: 3 }) ? 'is-active' : undefined}
            title="Tiêu đề 3"
            aria-label="Tiêu đề 3"
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          >
            <Heading3 size={16} />
          </button>
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            className={editor.isActive('bold') ? 'is-active' : undefined}
            title="In đậm"
            aria-label="In đậm"
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold size={16} />
          </button>
          <button
            type="button"
            className={editor.isActive('italic') ? 'is-active' : undefined}
            title="In nghiêng"
            aria-label="In nghiêng"
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic size={16} />
          </button>
          <button
            type="button"
            className={editor.isActive('underline') ? 'is-active' : undefined}
            title="Gạch chân"
            aria-label="Gạch chân"
            onClick={() => editor.chain().focus().toggleUnderline().run()}
          >
            <UnderlineIcon size={16} />
          </button>
          <button
            type="button"
            className={editor.isActive('strike') ? 'is-active' : undefined}
            title="Gạch ngang"
            aria-label="Gạch ngang"
            onClick={() => editor.chain().focus().toggleStrike().run()}
          >
            <Strikethrough size={16} />
          </button>
          <button
            type="button"
            className={editor.isActive('code') ? 'is-active' : undefined}
            title="Code inline"
            aria-label="Code inline"
            onClick={() => editor.chain().focus().toggleCode().run()}
          >
            <Code size={16} />
          </button>
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            className={editor.isActive('bulletList') ? 'is-active' : undefined}
            title="Danh sách không thứ tự"
            aria-label="Danh sách không thứ tự"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <List size={16} />
          </button>
          <button
            type="button"
            className={editor.isActive('orderedList') ? 'is-active' : undefined}
            title="Danh sách có thứ tự"
            aria-label="Danh sách có thứ tự"
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered size={16} />
          </button>
          <button
            type="button"
            className={editor.isActive('blockquote') ? 'is-active' : undefined}
            title="Trích dẫn"
            aria-label="Trích dẫn"
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            <Quote size={16} />
          </button>
          <button
            type="button"
            className={editor.isActive('codeBlock') ? 'is-active' : undefined}
            title="Khối mã"
            aria-label="Khối mã"
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          >
            <FileCode2 size={16} />
          </button>
          <button
            type="button"
            title="Đường phân cách"
            aria-label="Đường phân cách"
            onClick={() => editor.chain().focus().setHorizontalRule().run()}
          >
            <Minus size={16} />
          </button>
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            className={editor.isActive('link') ? 'is-active' : undefined}
            title="Chèn liên kết"
            aria-label="Chèn liên kết"
            onClick={() => {
              const previous = (editor.getAttributes('link').href as string | undefined) ?? '';
              setLinkInput(previous);
              setLinkOpen(!linkOpen);
            }}
          >
            <Link2 size={16} />
          </button>
          {editor.isActive('link') && (
            <button
              type="button"
              title="Gỡ liên kết"
              aria-label="Gỡ liên kết"
              onClick={() => editor.chain().focus().unsetLink().run()}
            >
              <Unlink size={16} />
            </button>
          )}
          <button
            type="button"
            title="Chèn bảng 3x3"
            aria-label="Chèn bảng"
            onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
          >
            <Table2 size={16} />
          </button>
        </div>

        {inTable && (
          <div className="toolbar-group">
            <button type="button" onClick={() => editor.chain().focus().addColumnAfter().run()}>
              +Cột
            </button>
            <button type="button" onClick={() => editor.chain().focus().addRowAfter().run()}>
              +Hàng
            </button>
            <button type="button" onClick={() => editor.chain().focus().deleteColumn().run()}>
              -Cột
            </button>
            <button type="button" onClick={() => editor.chain().focus().deleteRow().run()}>
              -Hàng
            </button>
            <button
              type="button"
              title="Xóa bảng"
              aria-label="Xóa bảng"
              onClick={() => editor.chain().focus().deleteTable().run()}
            >
              <Trash2 size={15} />
            </button>
          </div>
        )}
      </div>

      {linkOpen && (
        <form
          className="editor-link-popover"
          onSubmit={(event) => {
            event.preventDefault();
            applyLink();
          }}
        >
          <input
            type="url"
            placeholder="https://example.com"
            value={linkInput}
            onChange={(event) => setLinkInput(event.target.value)}
            autoFocus
          />
          <button type="submit" className="primary-button knowledge-primary-btn">
            Áp dụng
          </button>
          <button type="button" className="secondary-button" onClick={() => setLinkOpen(false)}>
            Hủy
          </button>
        </form>
      )}

      <div className="knowledge-editor-surface">
        <input
          type="text"
          className="knowledge-editor-title"
          value={title}
          maxLength={255}
          placeholder="Tiêu đề tài liệu..."
          aria-label="Tiêu đề tài liệu"
          onChange={(event) => handleTitleChange(event.target.value)}
        />
        <EditorContent editor={editor} className="knowledge-prose knowledge-tiptap-content" />
      </div>
    </div>
  );
}
