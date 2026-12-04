import axios from 'axios';
import { BookmarkPlus, CircleAlert, CircleCheck, ExternalLink, Globe, Plus, RefreshCw, Search, Star, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../api';
import { useAppSession } from '../app-layout';
import { useSession } from '../session';
import { BookmarkDialog, DeleteBookmarkDialog } from './bookmark-dialog';
import { BookmarkGroup } from './bookmark-group';
import { BookmarkIcon, websiteUrl } from './bookmark-icon';
import {
  bookmarkCategory, categories, categoryLabels, listBookmarks, removeBookmark, reorderBookmarks, saveBookmark, setBookmarkFavorite,
} from './bookmarks-api';
import type { Bookmark, Category } from './bookmarks-api';

type DialogState = { mode: 'add' } | { mode: 'edit' | 'delete'; bookmark: Bookmark };
type Toast = { text: string; failed: boolean };

function sortBookmarks(items: Bookmark[]) {
  return [...items].sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export default function BookmarksPage() {
  const { accessToken } = useAppSession();
  const { end } = useSession();
  const [items, setItems] = useState<Bookmark[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [dialogError, setDialogError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Category | ''>('');
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [busy, setBusy] = useState(false);
  const changing = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void listBookmarks(accessToken, controller.signal).then((result) => {
      if (!controller.signal.aborted) setItems(result);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (axios.isAxiosError(error) && error.response?.status === 401) end();
      else setLoadError(errorMessage(error));
    });
    return () => controller.abort();
  }, [accessToken, attempt, end]);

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
      if (axios.isAxiosError(error) && error.response?.status === 401) {
        end();
        return;
      }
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
    setItems((previous) => previous?.map((item) => item.id === bookmark.id ? bookmark : item) ?? null);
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
    if (query && ![item.name, item.url, item.description].some((value) => value?.toLocaleLowerCase('vi').includes(query))) continue;
    const group = groups.get(category) ?? [];
    group.push(item);
    groups.set(category, group);
    if (item.isFavorite) favorites.push(item);
  }

  return <main className="bookmarks-page">
    <header className="bookmark-heading">
      <div>
        <div className="bookmark-heading-line"><h1>Web &amp; API</h1>
          {items && <span className="bookmark-total">{items.length} website</span>}
        </div>
        <p className="muted">Lưu và mở nhanh các website, dashboard và công cụ bạn thường dùng.</p>
      </div>
      <button type="button" className="primary-button bookmark-button" onClick={() => showDialog({ mode: 'add' })} disabled={busy || items === null}>
        <Plus size={19} /> Thêm website
      </button>
    </header>

    <div className="bookmark-toolbar">
      <label className="bookmark-search">
        <Search size={19} />
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} maxLength={200}
          placeholder="Tìm theo tên, URL hoặc ghi chú" aria-label="Tìm website" />
      </label>
      <select aria-label="Lọc theo danh mục" value={filter} onChange={(event) => {
        const value = event.target.value;
        setFilter(value ? bookmarkCategory(value) : '');
      }}>
        <option value="">Tất cả danh mục</option>
        {categories.map((category) => <option key={category} value={category}>
          {categoryLabels[category]}{items ? ` (${counts.get(category) ?? 0})` : ''}
        </option>)}
      </select>
      <button type="button" className="secondary-button favorite-filter" aria-pressed={favoriteOnly}
        onClick={() => setFavoriteOnly(!favoriteOnly)}><Star size={17} fill={favoriteOnly ? 'currentColor' : 'none'} /> Yêu thích</button>
    </div>

    {loadError ? <div className="bookmark-empty" role="alert">
      <CircleAlert size={27} /><h2>Không tải được website</h2><p>{loadError}</p>
      <button className="secondary-button" type="button" onClick={() => {
        setLoadError('');
        setItems(null);
        setAttempt((value) => value + 1);
      }}><RefreshCw size={16} /> Thử lại</button>
    </div> : items === null ? <div role="status" aria-label="Đang tải website" className="bookmark-grid bookmark-skeletons">
      {[0, 1, 2, 3].map((item) => <div className="bookmark-skeleton" key={item} aria-hidden="true"><i /><i /><i /></div>)}
    </div> : items.length === 0 ? <div className="bookmark-empty">
      <BookmarkPlus size={28} /><h2>Chưa lưu website nào</h2><p>Thêm lối tắt đầu tiên để mở nhanh từ đây.</p>
      <button type="button" className="secondary-button" onClick={() => showDialog({ mode: 'add' })}><Plus size={16} /> Thêm website</button>
    </div> : groups.size === 0 ? <div className="bookmark-empty">
      <Search size={28} /><h2>Không tìm thấy website</h2><p>Thử đổi từ khóa hoặc bộ lọc.</p>
      <button type="button" className="secondary-button" onClick={() => {
        setSearch(''); setFilter(''); setFavoriteOnly(false);
      }}>Xóa bộ lọc</button>
    </div> : <>
      {!favoriteOnly && favorites.length > 0 && <section className="bookmark-favorites" aria-labelledby="favorites-heading">
        <div className="bookmark-group-title"><Star size={18} /><h2 id="favorites-heading">Yêu thích</h2><span>{favorites.length}</span></div>
        <div className="bookmark-favorite-list">
          {favorites.map((item) => {
            const url = websiteUrl(item.url);
            return url ? <a key={item.id} href={url.href} target="_blank" rel="noopener noreferrer"
              aria-label={`Mở mục yêu thích ${item.name} trong tab mới`}>
              <BookmarkIcon hostname={url.hostname} iconUrl={item.iconUrl} />
              <span>{item.name}</span><ExternalLink size={14} />
            </a> : <span className="bookmark-favorite-invalid" key={item.id}><Globe size={16} /> {item.name}</span>;
          })}
        </div>
      </section>}
      {categories.map((category) => {
        const bookmarks = groups.get(category);
        return bookmarks && <BookmarkGroup key={category} category={category} bookmarks={bookmarks} busy={busy}
          onEdit={(bookmark) => showDialog({ mode: 'edit', bookmark })}
          onDelete={(bookmark) => showDialog({ mode: 'delete', bookmark })}
          onFavorite={(bookmark) => {
            void change(bookmark.isFavorite ? 'Đã bỏ yêu thích.' : 'Đã thêm vào yêu thích.', async () => {
              updateItem({ ...bookmark, isFavorite: !bookmark.isFavorite });
              updateItem(await setBookmarkFavorite(accessToken, bookmark.id, !bookmark.isFavorite));
            }, () => updateItem(bookmark));
          }}
          onReorder={(category, ids) => {
            if (ids.length > 1000) {
              setToast({ text: 'Hãy lọc danh sách để sắp xếp tối đa 1000 website mỗi lần.', failed: true });
              return;
            }
            void change('Đã lưu thứ tự website.', async () => {
              const changes = new Map((await reorderBookmarks(accessToken, category, ids)).map((item) => [item.id, item]));
              setItems((previous) => previous?.map((item) => ({ ...item, ...changes.get(item.id) })) ?? null);
            });
          }} />;
      })}
    </>}

    {dialog?.mode === 'delete' ? <DeleteBookmarkDialog bookmark={dialog.bookmark} busy={busy} error={dialogError}
      onDismiss={() => showDialog(null)} onConfirm={() => {
        void change('Đã xóa website.', async () => {
          await removeBookmark(accessToken, dialog.bookmark.id);
          setItems((previous) => previous?.filter((item) => item.id !== dialog.bookmark.id) ?? null);
          showDialog(null);
        });
      }} /> : dialog && <BookmarkDialog bookmark={dialog.mode === 'edit' ? dialog.bookmark : undefined}
      busy={busy} error={dialogError} onDismiss={() => showDialog(null)} onSave={async (input) => {
        const id = dialog.mode === 'edit' ? dialog.bookmark.id : undefined;
        await change(id ? 'Đã cập nhật website.' : 'Đã thêm website.', async () => {
          const bookmark = await saveBookmark(accessToken, input, id);
          if (id) updateItem(bookmark);
          else {
            setItems((previous) => [...(previous ?? []), bookmark]);
            if (search || filter || favoriteOnly) {
              setSearch(''); setFilter(''); setFavoriteOnly(false);
            }
          }
          showDialog(null);
        });
      }} />}

    {toast && <div className={`bookmark-toast${toast.failed ? ' toast-error' : ''}`} role={toast.failed ? 'alert' : 'status'}>
      {toast.failed ? <CircleAlert size={19} /> : <CircleCheck size={19} />}
      <span>{toast.text}</span><button type="button" className="bookmark-tool" aria-label="Đóng thông báo"
        onClick={() => setToast(null)}><X size={17} /></button>
    </div>}
  </main>;
}
