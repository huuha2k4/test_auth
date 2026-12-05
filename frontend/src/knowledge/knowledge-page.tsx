import axios from 'axios';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock3,
  Copy,
  EllipsisVertical,
  FilePlus2,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  Home,
  LayoutGrid,
  List,
  Pencil,
  RefreshCw,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useAppSession } from '../app-layout';
import {
  createDocument,
  createFolder,
  deleteDocument,
  deleteFolder,
  duplicateDocument,
  getDocument,
  getFolderContents,
  getFolderTree,
  getOverview,
  listDocuments,
  listFavoriteDocuments,
  listRecentDocuments,
  moveDocument,
  moveFolder,
  reorderDocuments,
  reorderFolders,
  searchKnowledge,
  setDocumentFavorite,
  updateDocument,
  updateFolder,
} from './knowledge-api';
import type {
  FolderTreeNode,
  KnowledgeDocumentSummary,
  KnowledgeFolder,
  KnowledgeOverview,
  KnowledgeSearchItem,
} from './knowledge-api';
import {
  DeleteKnowledgeDialog,
  DocumentTitleDialog,
  FolderDialog,
  MoveItemDialog,
} from './knowledge-dialogs';
import './knowledge.css';

type TabMode = 'all' | 'favorites' | 'recent' | 'updated';
type DialogState =
  | { type: 'create-folder' }
  | { type: 'edit-folder'; folder: KnowledgeFolder }
  | { type: 'move-folder'; folder: KnowledgeFolder }
  | { type: 'delete-folder'; folder: KnowledgeFolder }
  | { type: 'create-doc' }
  | { type: 'rename-doc'; doc: KnowledgeDocumentSummary }
  | { type: 'move-doc'; doc: KnowledgeDocumentSummary }
  | { type: 'delete-doc'; doc: KnowledgeDocumentSummary };

type Toast = { text: string; failed: boolean };

const shortDateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' });

function findBreadcrumbPath(nodes: FolderTreeNode[], targetId: string): KnowledgeFolder[] | null {
  for (const node of nodes) {
    if (node.id === targetId) return [node];
    if (node.children?.length) {
      const childPath = findBreadcrumbPath(node.children, targetId);
      if (childPath) return [node, ...childPath];
    }
  }
  return null;
}

function FolderCard({
  folder,
  index,
  total,
  busy,
  onEdit,
  onMove,
  onDelete,
  onReorder,
}: {
  folder: KnowledgeFolder;
  index: number;
  total: number;
  busy: boolean;
  onEdit: (folder: KnowledgeFolder) => void;
  onMove: (folder: KnowledgeFolder) => void;
  onDelete: (folder: KnowledgeFolder) => void;
  onReorder: (index: number, delta: -1 | 1) => void;
}) {
  const menuRef = useRef<HTMLDetailsElement>(null);
  const color = folder.color ?? '#6366F1';

  return (
    <article className="knowledge-card is-folder">
      <Link to={`/knowledge/folders/${folder.id}`} className="knowledge-card-link">
        <span className="knowledge-folder-icon" style={{ backgroundColor: `${color}1A`, color }}>
          <Folder size={20} />
        </span>
        <div className="knowledge-card-body">
          <strong>{folder.name}</strong>
          <small>
            {folder._count.children > 0 ? `${folder._count.children} thư mục · ` : ''}
            {folder._count.documents} tài liệu
          </small>
          {folder.description && <p className="knowledge-card-desc">{folder.description}</p>}
        </div>
      </Link>

      <div className="knowledge-card-actions">
        <details
          ref={menuRef}
          className="knowledge-menu"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }}
        >
          <summary className="knowledge-icon-btn" aria-label={`Thao tác với ${folder.name}`}>
            <EllipsisVertical size={16} />
          </summary>
          <div className="knowledge-popover">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (menuRef.current) menuRef.current.open = false;
                onEdit(folder);
              }}
            >
              <Pencil size={15} /> Chỉnh sửa
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (menuRef.current) menuRef.current.open = false;
                onMove(folder);
              }}
            >
              <FolderInput size={15} /> Di chuyển
            </button>
            {index > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (menuRef.current) menuRef.current.open = false;
                  onReorder(index, -1);
                }}
              >
                <ArrowUp size={15} /> Lên trên
              </button>
            )}
            {index < total - 1 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (menuRef.current) menuRef.current.open = false;
                  onReorder(index, 1);
                }}
              >
                <ArrowDown size={15} /> Xuống dưới
              </button>
            )}
            <button
              type="button"
              className="is-danger"
              disabled={busy}
              onClick={() => {
                if (menuRef.current) menuRef.current.open = false;
                onDelete(folder);
              }}
            >
              <Trash2 size={15} /> Xóa
            </button>
          </div>
        </details>
      </div>
    </article>
  );
}

function DocumentCard({
  doc,
  index,
  total,
  canReorder,
  busy,
  onFavorite,
  onRename,
  onMove,
  onDuplicate,
  onDelete,
  onReorder,
}: {
  doc: KnowledgeDocumentSummary;
  index: number;
  total: number;
  canReorder: boolean;
  busy: boolean;
  onFavorite: (doc: KnowledgeDocumentSummary) => void;
  onRename: (doc: KnowledgeDocumentSummary) => void;
  onMove: (doc: KnowledgeDocumentSummary) => void;
  onDuplicate: (doc: KnowledgeDocumentSummary) => void;
  onDelete: (doc: KnowledgeDocumentSummary) => void;
  onReorder: (index: number, delta: -1 | 1) => void;
}) {
  const menuRef = useRef<HTMLDetailsElement>(null);

  return (
    <article className="knowledge-card is-document">
      <Link to={`/knowledge/documents/${doc.id}`} className="knowledge-card-link">
        <span className="knowledge-doc-icon" aria-hidden="true">
          <FileText size={19} />
        </span>
        <div className="knowledge-card-body">
          <strong>{doc.title}</strong>
          <small>Cập nhật {shortDateFormat.format(new Date(doc.updatedAt))}</small>
        </div>
      </Link>

      <div className="knowledge-card-actions">
        <button
          type="button"
          className={`knowledge-icon-btn${doc.isFavorite ? ' is-starred' : ''}`}
          aria-label={doc.isFavorite ? `Bỏ yêu thích ${doc.title}` : `Yêu thích ${doc.title}`}
          aria-pressed={doc.isFavorite}
          disabled={busy}
          onClick={() => onFavorite(doc)}
        >
          <Star size={16} fill={doc.isFavorite ? 'currentColor' : 'none'} />
        </button>

        <details
          ref={menuRef}
          className="knowledge-menu"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }}
        >
          <summary className="knowledge-icon-btn" aria-label={`Thao tác với ${doc.title}`}>
            <EllipsisVertical size={16} />
          </summary>
          <div className="knowledge-popover">
            <Link
              to={`/knowledge/documents/${doc.id}?mode=edit`}
              className="knowledge-popover-link"
              onClick={() => {
                if (menuRef.current) menuRef.current.open = false;
              }}
            >
              <Pencil size={15} /> Chỉnh sửa
            </Link>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (menuRef.current) menuRef.current.open = false;
                onRename(doc);
              }}
            >
              <FileText size={15} /> Đổi tên
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (menuRef.current) menuRef.current.open = false;
                onMove(doc);
              }}
            >
              <FolderInput size={15} /> Di chuyển
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (menuRef.current) menuRef.current.open = false;
                onDuplicate(doc);
              }}
            >
              <Copy size={15} /> Sao chép
            </button>
            {canReorder && index > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (menuRef.current) menuRef.current.open = false;
                  onReorder(index, -1);
                }}
              >
                <ArrowUp size={15} /> Lên trên
              </button>
            )}
            {canReorder && index < total - 1 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (menuRef.current) menuRef.current.open = false;
                  onReorder(index, 1);
                }}
              >
                <ArrowDown size={15} /> Xuống dưới
              </button>
            )}
            <button
              type="button"
              className="is-danger"
              disabled={busy}
              onClick={() => {
                if (menuRef.current) menuRef.current.open = false;
                onDelete(doc);
              }}
            >
              <Trash2 size={15} /> Xóa
            </button>
          </div>
        </details>
      </div>
    </article>
  );
}

export default function KnowledgePage() {
  useAppSession();
  const { folderId } = useParams<{ folderId?: string }>();
  const navigate = useNavigate();

  const [tab, setTab] = useState<TabMode>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [overview, setOverview] = useState<KnowledgeOverview | null>(null);
  const [currentFolder, setCurrentFolder] = useState<KnowledgeFolder | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<KnowledgeFolder[]>([]);
  const [folders, setFolders] = useState<KnowledgeFolder[] | null>(null);
  const [documents, setDocuments] = useState<KnowledgeDocumentSummary[] | null>(null);
  const [favoriteDocs, setFavoriteDocs] = useState<KnowledgeDocumentSummary[] | null>(null);
  const [recentDocs, setRecentDocs] = useState<KnowledgeDocumentSummary[] | null>(null);
  const [searchResults, setSearchResults] = useState<KnowledgeSearchItem[] | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);

  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [dialogError, setDialogError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(searchInput.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Reset tab when switching folders
  useEffect(() => {
    setTab('all');
  }, [folderId]);

  // Load root overview or folder contents
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');

    if (folderId) {
      Promise.all([
        getFolderContents(folderId, { limit: 100 }, controller.signal),
        getFolderTree(controller.signal).catch(() => null),
      ])
        .then(([contents, tree]) => {
          if (controller.signal.aborted) return;
          setCurrentFolder(contents.folder);
          setFolders(contents.folders.items);
          setDocuments(contents.documents.items);
          setBreadcrumbs(tree ? findBreadcrumbPath(tree, folderId) ?? [contents.folder] : [contents.folder]);
          setLoading(false);
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          setLoadError(errorMessage(error));
          setLoading(false);
        });
    } else {
      Promise.all([
        getOverview(controller.signal),
        listDocuments({ folderId: 'root', limit: 100 }, controller.signal),
      ])
        .then(([ov, rootDocs]) => {
          if (controller.signal.aborted) return;
          setCurrentFolder(null);
          setBreadcrumbs([]);
          setOverview(ov);
          setFolders(ov.rootFolders);
          setDocuments(rootDocs.items);
          setLoading(false);
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          setLoadError(errorMessage(error));
          setLoading(false);
        });
    }

    return () => controller.abort();
  }, [folderId, reloadKey]);

  // Lazy-load favorites or recent documents only when the user selects those tabs
  useEffect(() => {
    if (folderId || tab === 'all' || tab === 'updated') return;
    const controller = new AbortController();

    if (tab === 'favorites') {
      void listFavoriteDocuments({ limit: 100 }, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) setFavoriteDocs(res.items);
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setToast({ text: errorMessage(error), failed: true });
        });
    } else if (tab === 'recent') {
      void listRecentDocuments({ limit: 100 }, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) setRecentDocs(res.items);
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setToast({ text: errorMessage(error), failed: true });
        });
    }

    return () => controller.abort();
  }, [tab, folderId, reloadKey]);

  // Debounced search
  useEffect(() => {
    if (!debouncedQuery) {
      setSearchResults(null);
      setSearchLoading(false);
      return;
    }

    const controller = new AbortController();
    setSearchLoading(true);
    void searchKnowledge({ q: debouncedQuery, limit: 50 }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setSearchResults(res.items);
          setSearchLoading(false);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setSearchLoading(false);
          setToast({ text: errorMessage(error), failed: true });
        }
      });

    return () => controller.abort();
  }, [debouncedQuery]);

  async function runAction(successText: string, work: () => Promise<void>, closeOnSuccess = true) {
    setBusy(true);
    setDialogError('');
    try {
      await work();
      if (closeOnSuccess) setDialog(null);
      setToast({ text: successText, failed: false });
      setReloadKey((k) => k + 1);
    } catch (error) {
      const msg = errorMessage(error);
      if (dialog) setDialogError(msg);
      setToast({ text: msg, failed: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleReorderFolders(index: number, delta: -1 | 1) {
    if (!folders) return;
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= folders.length) return;
    const next = [...folders];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    setFolders(next);
    try {
      await reorderFolders(folderId ?? null, next.map((f) => f.id));
    } catch (error) {
      setToast({ text: errorMessage(error), failed: true });
      setReloadKey((k) => k + 1);
    }
  }

  async function handleReorderDocuments(index: number, delta: -1 | 1) {
    if (!documents) return;
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= documents.length) return;
    const next = [...documents];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    setDocuments(next);
    try {
      await reorderDocuments(folderId ?? null, next.map((d) => d.id));
    } catch (error) {
      setToast({ text: errorMessage(error), failed: true });
      setReloadKey((k) => k + 1);
    }
  }

  const displayedDocs =
    tab === 'favorites'
      ? favoriteDocs
      : tab === 'recent'
        ? recentDocs
        : tab === 'updated'
          ? overview?.recentlyUpdated ?? []
          : !folderId && documents?.length === 0 && (overview?.recentlyUpdated.length ?? 0) > 0
            ? overview?.recentlyUpdated ?? []
            : documents;

  const showingRecentFallback =
    tab === 'all' &&
    !folderId &&
    documents?.length === 0 &&
    (overview?.recentlyUpdated.length ?? 0) > 0;

  const isEmptyRoot =
    !folderId &&
    !loading &&
    !loadError &&
    overview &&
    overview.folderCount === 0 &&
    overview.documentCount === 0;

  const isEmptyFolder =
    !!folderId &&
    !loading &&
    !loadError &&
    folders !== null &&
    documents !== null &&
    folders.length === 0 &&
    documents.length === 0;

  return (
    <main className="knowledge-page">
      {folderId ? (
        <header className="knowledge-header">
          <div>
            <nav className="knowledge-breadcrumbs" aria-label="Đường dẫn thư mục">
              <Link to="/knowledge">
                <Home size={14} />
                <span>Kho kiến thức</span>
              </Link>
              {breadcrumbs.map((crumb, idx) => (
                <span key={crumb.id} className="breadcrumb-step">
                  <ChevronRight size={14} aria-hidden="true" />
                  {idx === breadcrumbs.length - 1 ? (
                    <span aria-current="page">{crumb.name}</span>
                  ) : (
                    <Link to={`/knowledge/folders/${crumb.id}`}>{crumb.name}</Link>
                  )}
                </span>
              ))}
            </nav>
            <div className="knowledge-title-row">
              <span
                className="knowledge-title-icon"
                style={
                  currentFolder?.color
                    ? { backgroundColor: `${currentFolder.color}1A`, color: currentFolder.color }
                    : undefined
                }
                aria-hidden="true"
              >
                <Folder size={22} />
              </span>
              <div>
                <h1>{currentFolder ? currentFolder.name : 'Thư mục'}</h1>
                <p className="muted">
                  {currentFolder?.description ?? 'Quản lý thư mục con và tài liệu bên trong.'}
                </p>
              </div>
            </div>
          </div>

          <div className="knowledge-header-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={busy || loading}
              onClick={() => {
                setDialogError('');
                setDialog({ type: 'create-folder' });
              }}
            >
              <FolderPlus size={17} />
              <span>Tạo thư mục</span>
            </button>
            <button
              type="button"
              className="primary-button knowledge-primary-btn"
              disabled={busy || loading}
              onClick={() => {
                setDialogError('');
                setDialog({ type: 'create-doc' });
              }}
            >
              <FilePlus2 size={17} />
              <span>Tạo tài liệu</span>
            </button>
          </div>
        </header>
      ) : (
        <section className="knowledge-hero" aria-label="Kho kiến thức">
          <div className="knowledge-hero-copy">
            <h1>
              Kho <span>kiến thức</span>
            </h1>
            <p>Lưu trữ tài liệu, ghi chú học tập và hệ thống hóa kiến thức cá nhân theo thư mục.</p>

            <div className="knowledge-hero-bottom">
              <div className="knowledge-hero-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={busy || loading}
                  onClick={() => {
                    setDialogError('');
                    setDialog({ type: 'create-folder' });
                  }}
                >
                  <FolderPlus size={16} />
                  <span>Tạo thư mục</span>
                </button>
                <button
                  type="button"
                  className="primary-button knowledge-primary-btn"
                  disabled={busy || loading}
                  onClick={() => {
                    setDialogError('');
                    setDialog({ type: 'create-doc' });
                  }}
                >
                  <FilePlus2 size={16} />
                  <span>Tạo tài liệu</span>
                </button>
              </div>

              {overview && (
                <div className="knowledge-hero-stats" aria-label="Thống kê nhanh">
                  <span>{overview.folderCount} thư mục</span>
                  <span>{overview.documentCount} tài liệu</span>
                  <span>{overview.favoriteCount} yêu thích</span>
                </div>
              )}
            </div>
          </div>

          <svg className="knowledge-hero-art" viewBox="0 0 280 140" aria-hidden="true">
            <rect x="48" y="24" width="124" height="92" rx="12" fill="#ffffff" stroke="#dbe6fa" strokeWidth="2" />
            <rect x="64" y="42" width="68" height="8" rx="4" fill="#1d63ed" opacity="0.85" />
            <rect x="64" y="58" width="92" height="6" rx="3" fill="#cbd5e1" />
            <rect x="64" y="70" width="82" height="6" rx="3" fill="#cbd5e1" />
            <rect x="64" y="82" width="56" height="6" rx="3" fill="#cbd5e1" />
            <rect x="148" y="46" width="84" height="68" rx="12" fill="#1d63ed" opacity="0.12" />
            <rect x="158" y="54" width="76" height="60" rx="10" fill="#ffffff" stroke="#bfdbfe" strokeWidth="2" />
            <path d="M180 72h32M180 84h24M180 96h28" stroke="#3b82f6" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
        </section>
      )}

      <div className="knowledge-toolbar">
        <label className="knowledge-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={searchInput}
            maxLength={200}
            placeholder="Tìm kiếm tài liệu và thư mục..."
            aria-label="Tìm kiếm tài liệu và thư mục"
            onChange={(event) => setSearchInput(event.target.value)}
          />
          {searchInput && (
            <button
              type="button"
              className="knowledge-clear-search"
              aria-label="Xóa từ khóa"
              onClick={() => setSearchInput('')}
            >
              <X size={14} />
            </button>
          )}
        </label>

        <div className="knowledge-toolbar-right">
          {!folderId && !debouncedQuery && (
            <div className="knowledge-tabs" role="tablist" aria-label="Bộ lọc tài liệu">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'all'}
                className={tab === 'all' ? 'is-active' : undefined}
                onClick={() => setTab('all')}
              >
                Tất cả
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'favorites'}
                className={tab === 'favorites' ? 'is-active' : undefined}
                onClick={() => setTab('favorites')}
              >
                <Star size={14} />
                <span>Yêu thích {overview ? `(${overview.favoriteCount})` : ''}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'recent'}
                className={tab === 'recent' ? 'is-active' : undefined}
                onClick={() => setTab('recent')}
              >
                <Clock3 size={14} />
                <span>Xem gần đây</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'updated'}
                className={tab === 'updated' ? 'is-active' : undefined}
                onClick={() => setTab('updated')}
              >
                Mới chỉnh sửa
              </button>
            </div>
          )}

          <div className="bookmark-view-toggle" role="group" aria-label="Chế độ hiển thị">
            <button
              type="button"
              className={viewMode === 'grid' ? 'is-active' : undefined}
              aria-label="Dạng lưới"
              onClick={() => setViewMode('grid')}
            >
              <LayoutGrid size={16} />
            </button>
            <button
              type="button"
              className={viewMode === 'list' ? 'is-active' : undefined}
              aria-label="Dạng danh sách"
              onClick={() => setViewMode('list')}
            >
              <List size={16} />
            </button>
          </div>
        </div>
      </div>

      {debouncedQuery ? (
        <section className="knowledge-section" aria-label="Kết quả tìm kiếm">
          <div className="knowledge-section-head">
            <h2>Kết quả tìm kiếm cho "{debouncedQuery}"</h2>
            {searchResults && <span>{searchResults.length} kết quả</span>}
          </div>

          {searchLoading ? (
            <div className="knowledge-empty" role="status">
              Đang tìm kiếm…
            </div>
          ) : !searchResults?.length ? (
            <div className="knowledge-empty">
              <Search size={28} />
              <h3>Không tìm thấy kết quả phù hợp</h3>
              <p>Thử từ khóa khác hoặc kiểm tra lại chính tả.</p>
            </div>
          ) : (
            <div className={`knowledge-grid${viewMode === 'list' ? ' is-list' : ''}`}>
              {searchResults.map((item) => (
                <article key={`${item.type}-${item.id}`} className="knowledge-card">
                  <Link
                    to={
                      item.type === 'folder'
                        ? `/knowledge/folders/${item.id}`
                        : `/knowledge/documents/${item.id}`
                    }
                    className="knowledge-card-link"
                  >
                    <span className={item.type === 'folder' ? 'knowledge-folder-icon' : 'knowledge-doc-icon'}>
                      {item.type === 'folder' ? <Folder size={19} /> : <FileText size={19} />}
                    </span>
                    <div className="knowledge-card-body">
                      <strong>{item.title}</strong>
                      <small>{item.type === 'folder' ? 'Thư mục' : 'Tài liệu'}</small>
                      {item.preview && <p className="knowledge-card-desc">{item.preview}</p>}
                    </div>
                  </Link>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : loadError ? (
        <div className="knowledge-empty" role="alert">
          <CircleAlert size={28} />
          <h3>Không tải được Kho kiến thức</h3>
          <p>{loadError}</p>
          <button type="button" className="secondary-button" onClick={() => setReloadKey((k) => k + 1)}>
            <RefreshCw size={15} /> Thử lại
          </button>
        </div>
      ) : loading ? (
        <div className={`knowledge-grid${viewMode === 'list' ? ' is-list' : ''}`} role="status" aria-label="Đang tải">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="knowledge-skeleton" aria-hidden="true">
              <i />
              <i />
            </div>
          ))}
        </div>
      ) : isEmptyRoot || isEmptyFolder ? (
        <div className="knowledge-empty">
          <BookOpen size={32} />
          <h3>{isEmptyFolder ? 'Thư mục này chưa có nội dung' : 'Kho kiến thức chưa có dữ liệu'}</h3>
          <p>
            {isEmptyFolder
              ? 'Tạo thư mục con hoặc tài liệu đầu tiên trong thư mục này.'
              : 'Bắt đầu xây dựng không gian ghi chú bằng cách tạo thư mục hoặc tài liệu đầu tiên.'}
          </p>
          <div className="knowledge-empty-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setDialogError('');
                setDialog({ type: 'create-folder' });
              }}
            >
              <FolderPlus size={16} /> Tạo thư mục
            </button>
            <button
              type="button"
              className="primary-button knowledge-primary-btn"
              onClick={() => {
                setDialogError('');
                setDialog({ type: 'create-doc' });
              }}
            >
              <FilePlus2 size={16} /> Tạo tài liệu
            </button>
          </div>
        </div>
      ) : (
        <>
          {tab === 'all' && folders && folders.length > 0 && (
            <section className="knowledge-section" aria-labelledby="folders-heading">
              <div className="knowledge-section-head">
                <h2 id="folders-heading">Thư mục</h2>
                <span>{folders.length}</span>
              </div>
              <div className={`knowledge-grid${viewMode === 'list' ? ' is-list' : ''}`}>
                {folders.map((folder, index) => (
                  <FolderCard
                    key={folder.id}
                    folder={folder}
                    index={index}
                    total={folders.length}
                    busy={busy}
                    onEdit={(target) => {
                      setDialogError('');
                      setDialog({ type: 'edit-folder', folder: target });
                    }}
                    onMove={(target) => {
                      setDialogError('');
                      setDialog({ type: 'move-folder', folder: target });
                    }}
                    onDelete={(target) => {
                      setDialogError('');
                      setDialog({ type: 'delete-folder', folder: target });
                    }}
                    onReorder={(idx, delta) => void handleReorderFolders(idx, delta)}
                  />
                ))}
              </div>
            </section>
          )}

          {(displayedDocs === null || displayedDocs.length > 0 || tab !== 'all' || !folders?.length) && (
            <section className="knowledge-section" aria-labelledby="docs-heading">
              <div className="knowledge-section-head">
                <h2 id="docs-heading">
                  {tab === 'favorites'
                    ? 'Tài liệu yêu thích'
                    : tab === 'recent'
                      ? 'Xem gần đây'
                      : tab === 'updated' || showingRecentFallback
                        ? 'Tài liệu mới chỉnh sửa'
                        : 'Tài liệu'}
                </h2>
                {displayedDocs && <span>{displayedDocs.length}</span>}
              </div>

              {displayedDocs === null ? (
                <div className="knowledge-empty" role="status">
                  Đang tải tài liệu…
                </div>
              ) : displayedDocs.length === 0 ? (
                <div className="knowledge-empty">
                  <FileText size={26} />
                  <h3>Chưa có tài liệu nào</h3>
                  <p>Nhấn "Tạo tài liệu" để bắt đầu viết ghi chú mới.</p>
                </div>
              ) : (
                <div className={`knowledge-grid${viewMode === 'list' ? ' is-list' : ''}`}>
                  {displayedDocs.map((doc, index) => (
                    <DocumentCard
                      key={doc.id}
                      doc={doc}
                      index={index}
                      total={displayedDocs.length}
                      canReorder={tab === 'all' && !showingRecentFallback}
                      busy={busy}
                      onFavorite={(target) => {
                        void runAction(
                          target.isFavorite ? 'Đã bỏ yêu thích.' : 'Đã thêm vào yêu thích.',
                          async () => {
                            await setDocumentFavorite(target.id, !target.isFavorite);
                          },
                          false,
                        );
                      }}
                      onRename={(target) => {
                        setDialogError('');
                        setDialog({ type: 'rename-doc', doc: target });
                      }}
                      onMove={(target) => {
                        setDialogError('');
                        setDialog({ type: 'move-doc', doc: target });
                      }}
                      onDuplicate={(target) => {
                        void runAction(
                          `Đã tạo bản sao của "${target.title}".`,
                          async () => {
                            await duplicateDocument(target.id);
                          },
                          false,
                        );
                      }}
                      onDelete={(target) => {
                        setDialogError('');
                        setDialog({ type: 'delete-doc', doc: target });
                      }}
                      onReorder={(idx, delta) => void handleReorderDocuments(idx, delta)}
                    />
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {dialog?.type === 'create-folder' && (
        <FolderDialog
          parentName={currentFolder?.name}
          busy={busy}
          error={dialogError}
          onDismiss={() => setDialog(null)}
          onSave={(values) =>
            runAction('Đã tạo thư mục.', async () => {
              await createFolder({ ...values, parentId: folderId ?? null });
            })
          }
        />
      )}

      {dialog?.type === 'edit-folder' && (
        <FolderDialog
          folder={dialog.folder}
          busy={busy}
          error={dialogError}
          onDismiss={() => setDialog(null)}
          onSave={(values) =>
            runAction('Đã cập nhật thư mục.', async () => {
              await updateFolder(dialog.folder.id, values);
            })
          }
        />
      )}

      {dialog?.type === 'move-folder' && (
        <MoveItemDialog
          itemType="folder"
          itemName={dialog.folder.name}
          currentParentId={dialog.folder.parentId}
          excludeFolderId={dialog.folder.id}
          busy={busy}
          error={dialogError}
          onDismiss={() => setDialog(null)}
          onMove={(targetParentId) =>
            runAction('Đã di chuyển thư mục.', async () => {
              await moveFolder(dialog.folder.id, targetParentId);
            })
          }
        />
      )}

      {dialog?.type === 'delete-folder' && (
        <DeleteKnowledgeDialog
          itemType="folder"
          itemName={dialog.folder.name}
          busy={busy}
          error={dialogError}
          onDismiss={() => setDialog(null)}
          onConfirm={() =>
            runAction('Đã xóa thư mục.', async () => {
              await deleteFolder(dialog.folder.id);
            })
          }
        />
      )}

      {dialog?.type === 'create-doc' && (
        <DocumentTitleDialog
          title="Tạo tài liệu mới"
          submitLabel="Tạo và soạn thảo"
          busy={busy}
          error={dialogError}
          onDismiss={() => setDialog(null)}
          onSave={async (docTitle) => {
            setBusy(true);
            setDialogError('');
            try {
              const created = await createDocument({ title: docTitle, folderId: folderId ?? null });
              setDialog(null);
              navigate(`/knowledge/documents/${created.id}?mode=edit`);
            } catch (error) {
              const msg = errorMessage(error);
              setDialogError(msg);
              setToast({ text: msg, failed: true });
            } finally {
              setBusy(false);
            }
          }}
        />
      )}

      {dialog?.type === 'rename-doc' && (
        <DocumentTitleDialog
          title="Đổi tên tài liệu"
          initialTitle={dialog.doc.title}
          submitLabel="Lưu tên mới"
          busy={busy}
          error={dialogError}
          onDismiss={() => setDialog(null)}
          onSave={(newTitle) =>
            runAction('Đã đổi tên tài liệu.', async () => {
              const detail = await getDocument(dialog.doc.id);
              await updateDocument(dialog.doc.id, { version: detail.version, title: newTitle });
            })
          }
        />
      )}

      {dialog?.type === 'move-doc' && (
        <MoveItemDialog
          itemType="document"
          itemName={dialog.doc.title}
          currentParentId={dialog.doc.folderId}
          busy={busy}
          error={dialogError}
          onDismiss={() => setDialog(null)}
          onMove={(targetFolderId) =>
            runAction('Đã di chuyển tài liệu.', async () => {
              await moveDocument(dialog.doc.id, targetFolderId);
            })
          }
        />
      )}

      {dialog?.type === 'delete-doc' && (
        <DeleteKnowledgeDialog
          itemType="document"
          itemName={dialog.doc.title}
          busy={busy}
          error={dialogError}
          onDismiss={() => setDialog(null)}
          onConfirm={() =>
            runAction('Đã xóa tài liệu.', async () => {
              await deleteDocument(dialog.doc.id);
            })
          }
        />
      )}

      {toast && (
        <div
          className={`bookmark-toast${toast.failed ? ' bookmark-toast-error' : ''}`}
          role={toast.failed ? 'alert' : 'status'}
        >
          {toast.failed ? <CircleAlert size={18} /> : <CircleCheck size={18} />}
          <span>{toast.text}</span>
          <button type="button" aria-label="Đóng thông báo" onClick={() => setToast(null)}>
            <X size={16} />
          </button>
        </div>
      )}
    </main>
  );
}
