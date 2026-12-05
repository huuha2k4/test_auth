import {
  BookmarkPlus,
  CircleAlert,
  CircleCheck,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../api';
import { useAppSession } from '../app-layout';
import bookmarksBanner from '../assets/bookmarks-banner.jpg';
import { BookmarkDialog, DeleteBookmarkDialog } from './bookmark-dialog';
import { BookmarkGroup, CategoryIcon } from './bookmark-group';
import { BookmarkIcon, websiteUrl } from './bookmark-icon';
import {
  bookmarkCategory,
  categories,
  categoryLabels,
  listBookmarks,
  removeBookmark,
  reorderBookmarks,
  saveBookmark,
  setBookmarkFavorite,
} from './bookmarks-api';
import type { Bookmark, Category } from './bookmarks-api';

type DialogState = { mode: 'add' } | { mode: 'edit' | 'delete'; bookmark: Bookmark };
type Toast = { text: string; failed: boolean };

function sortBookmarks(items: Bookmark[]) {
  return [...items].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

export default function BookmarksPage() {
  const { sessionId } = useAppSession();
  const [items, setItems] = useState<Bookmark[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [dialogError, setDialogError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Category | ''>('');
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [busy, setBusy] = useState(false);
  const changing = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void listBookmarks(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setItems(result);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(errorMessage(error));
      });
    return () => controller.abort();
  }, [sessionId, attempt]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 4800);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  async function change(success: string, work: () => Promise<void>, rollback?: () => void) {
    if (changing.current) return;
    changing.current = true;
    setBusy(true);
    setDialogError('');
    try {
      await work();
      setToast({ text: success, failed: false });
    } catch (error) {
      rollback?.();
      const text = errorMessage(error);
      if (dialog) setDialogError(text);
      setToast({ text, failed: true });
    } finally {
      changing.current = false;
      setBusy(false);
    }
  }

  function showDialog(next: DialogState | null) {
    setDialogError('');
    setDialog(next);
  }

  function updateItem(bookmark: Bookmark) {
    setItems((previous) => previous?.map((item) => (item.id === bookmark.id ? bookmark : item)) ?? null);
  }

  const sorted = sortBookmarks(items ?? []);
  const query = search.trim().toLocaleLowerCase('vi');
  const groups = new Map<Category, Bookmark[]>();
  const counts = new Map<Category, number>();
  const favorites: Bookmark[] = [];

  for (const item of sorted) {
    const category = bookmarkCategory(item.category);
    counts.set(category, (counts.get(category) ?? 0) + 1);
    if ((filter && category !== filter) || (favoriteOnly && !item.isFavorite)) continue;
    if (
      query &&
      ![item.name, item.url, item.description].some((value) => value?.toLocaleLowerCase('vi').includes(query))
    ) {
      continue;
    }
    const group = groups.get(category) ?? [];
    group.push(item);
    groups.set(category, group);
    if (item.isFavorite) favorites.push(item);
  }

  const visibleCategories = categories.filter((category) => (counts.get(category) ?? 0) > 0);

  return (
    <main className="bookmarks-page">
      <section
        className="bookmarks-hero"
        aria-label="Website hay dùng"
        style={{ backgroundImage: `url(${bookmarksBanner})` }}
      >
        <div className="bookmarks-hero-copy">
          <h1>
            Website <span>hay dùng</span>
            <Sparkles className="hero-sparkles" size={26} fill="#fbbf24" aria-hidden="true" />
          </h1>
          <p>Lưu trữ, quản lý và truy cập nhanh các website, công cụ bạn thường dùng.</p>
        </div>
      </section>

      <div className="bookmarks-filter-bar">
        <div className="bookmark-pills" role="tablist" aria-label="Lọc theo danh mục">
          <button
            type="button"
            role="tab"
            aria-selected={filter === '' && !favoriteOnly}
            className={`bookmark-pill${filter === '' && !favoriteOnly ? ' is-active' : ''}`}
            onClick={() => {
              setFilter('');
              setFavoriteOnly(false);
            }}
          >
            <LayoutGrid size={15} />
            <span>Tất cả ({items?.length ?? 0})</span>
          </button>

          {visibleCategories.map((category) => (
            <button
              key={category}
              type="button"
              role="tab"
              aria-selected={filter === category && !favoriteOnly}
              className={`bookmark-pill${filter === category && !favoriteOnly ? ' is-active' : ''}`}
              onClick={() => {
                setFilter(category);
                setFavoriteOnly(false);
              }}
            >
              <CategoryIcon category={category} size={15} />
              <span>
                {categoryLabels[category]} ({counts.get(category) ?? 0})
              </span>
            </button>
          ))}

          <button
            type="button"
            role="tab"
            aria-selected={favoriteOnly}
            className={`bookmark-pill${favoriteOnly ? ' is-active' : ''}`}
            onClick={() => {
              setFavoriteOnly(!favoriteOnly);
              setFilter('');
            }}
          >
            <Star size={15} fill={favoriteOnly ? 'currentColor' : 'none'} />
            <span>Yêu thích</span>
          </button>
        </div>

        <div className="bookmarks-actions-right">
          <label className="bookmark-inline-search">
            <Search size={15} />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              maxLength={200}
              placeholder="Lọc nhanh..."
              aria-label="Tìm website"
            />
          </label>

          <div className="bookmark-view-toggle" role="group" aria-label="Chế độ hiển thị">
            <button
              type="button"
              className={viewMode === 'grid' ? 'is-active' : undefined}
              aria-label="Dạng lưới"
              title="Dạng lưới"
              onClick={() => setViewMode('grid')}
            >
              <LayoutGrid size={16} />
            </button>
            <button
              type="button"
              className={viewMode === 'list' ? 'is-active' : undefined}
              aria-label="Dạng danh sách"
              title="Dạng danh sách"
              onClick={() => setViewMode('list')}
            >
              <List size={16} />
            </button>
          </div>

          <button
            type="button"
            className="primary-button bookmark-button"
            onClick={() => showDialog({ mode: 'add' })}
            disabled={busy || items === null}
          >
            <Plus size={17} />
            <span>Thêm website</span>
          </button>
        </div>
      </div>

      {loadError ? (
        <div className="bookmark-empty" role="alert">
          <CircleAlert size={27} />
          <h2>Không tải được website</h2>
          <p>{loadError}</p>
          <button
            className="secondary-button"
            type="button"
            onClick={() => {
              setLoadError('');
              setItems(null);
              setAttempt((value) => value + 1);
            }}
          >
            <RefreshCw size={16} /> Thử lại
          </button>
        </div>
      ) : items === null ? (
        <div role="status" aria-label="Đang tải website" className="bookmark-grid bookmark-skeletons">
          {[0, 1, 2, 3, 4, 5].map((item) => (
            <div className="bookmark-skeleton" key={item} aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="bookmark-empty">
          <BookmarkPlus size={28} />
          <h2>Chưa lưu website nào</h2>
          <p>Thêm lối tắt đầu tiên để mở nhanh từ đây.</p>
          <button type="button" className="secondary-button" onClick={() => showDialog({ mode: 'add' })}>
            <Plus size={16} /> Thêm website
          </button>
        </div>
      ) : groups.size === 0 ? (
        <div className="bookmark-empty">
          <Search size={28} />
          <h2>Không tìm thấy website</h2>
          <p>Thử đổi từ khóa hoặc bộ lọc.</p>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setSearch('');
              setFilter('');
              setFavoriteOnly(false);
            }}
          >
            Xóa bộ lọc
          </button>
        </div>
      ) : (
        <>
          {!favoriteOnly && favorites.length > 0 && (
            <section className="bookmark-favorites" aria-labelledby="favorites-heading">
              <div className="bookmark-group-title">
                <Star size={17} />
                <h2 id="favorites-heading">Yêu thích</h2>
                <span>{favorites.length}</span>
              </div>
              <div className="bookmark-favorite-list">
                {favorites.map((item) => {
                  const url = websiteUrl(item.url);
                  return url ? (
                    <a
                      key={item.id}
                      href={url.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Mở mục yêu thích ${item.name} trong tab mới`}
                    >
                      <BookmarkIcon url={url} iconUrl={item.iconUrl} />
                      <span>{item.name}</span>
                    </a>
                  ) : null;
                })}
              </div>
            </section>
          )}

          {categories.map((category) => {
            const categoryItems = groups.get(category);
            if (!categoryItems?.length) return null;

            return (
              <BookmarkGroup
                key={category}
                category={category}
                bookmarks={categoryItems}
                viewMode={viewMode}
                busy={busy}
                onEdit={(bookmark) => showDialog({ mode: 'edit', bookmark })}
                onDelete={(bookmark) => showDialog({ mode: 'delete', bookmark })}
                onFavorite={(bookmark) => {
                  const next = { ...bookmark, isFavorite: !bookmark.isFavorite };
                  updateItem(next);
                  void change(
                    next.isFavorite ? `Đã thêm ${bookmark.name} vào yêu thích.` : `Đã bỏ yêu thích ${bookmark.name}.`,
                    async () => {
                      updateItem(await setBookmarkFavorite(bookmark.id, next.isFavorite));
                    },
                    () => updateItem(bookmark),
                  );
                }}
                onReorder={(groupCategory, ids) => {
                  const snapshot = items;
                  const order = new Map(ids.map((id, index) => [id, index]));
                  setItems(
                    items.map((item) => {
                      const nextOrder = order.get(item.id);
                      return nextOrder === undefined ? item : { ...item, sortOrder: nextOrder };
                    }),
                  );
                  void change(
                    'Đã cập nhật thứ tự.',
                    async () => {
                      const updated = new Map(
                        (await reorderBookmarks(groupCategory, ids)).map((row) => [row.id, row]),
                      );
                      setItems(
                        (previous) =>
                          previous?.map((item) => {
                            const row = updated.get(item.id);
                            return row ? { ...item, ...row } : item;
                          }) ?? null,
                      );
                    },
                    () => setItems(snapshot),
                  );
                }}
              />
            );
          })}
        </>
      )}

      {dialog && (dialog.mode === 'add' || dialog.mode === 'edit') && (
        <BookmarkDialog
          bookmark={dialog.mode === 'edit' ? dialog.bookmark : undefined}
          busy={busy}
          error={dialogError}
          onDismiss={() => showDialog(null)}
          onSave={async (values) => {
            const editing = dialog.mode === 'edit' ? dialog.bookmark : undefined;
            await change(
              editing ? 'Đã cập nhật website.' : 'Đã thêm website.',
              async () => {
                const saved = await saveBookmark(values, editing?.id);
                setItems((previous) =>
                  editing
                    ? previous?.map((item) => (item.id === saved.id ? saved : item)) ?? [saved]
                    : [...(previous ?? []), saved],
                );
                showDialog(null);
              },
            );
          }}
        />
      )}

      {dialog?.mode === 'delete' && (
        <DeleteBookmarkDialog
          bookmark={dialog.bookmark}
          busy={busy}
          error={dialogError}
          onDismiss={() => showDialog(null)}
          onConfirm={() => {
            const target = dialog.bookmark;
            void change('Đã xóa website.', async () => {
              await removeBookmark(target.id);
              setItems((previous) => previous?.filter((item) => item.id !== target.id) ?? null);
              showDialog(null);
            });
          }}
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
